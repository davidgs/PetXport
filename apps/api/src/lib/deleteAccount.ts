import { and, asc, eq, inArray, ne } from 'drizzle-orm';
import { globalDb, withOrg, withUser } from '../db/client.js';
import { legOffers, legs, memberships, messages, organizations, transports, users } from '../db/schema.js';
import { endAllSessions } from './auth.js';
import { HttpError } from './http.js';

/**
 * Removes a person and everything that is theirs alone: log-ins, passkeys, pictures, vehicles,
 * driver details, memberships, notification addresses and the chat messages they wrote.
 *
 * What belongs to a rescue stays with the rescue. Legs they had agreed to drive are opened again,
 * and transports they created pass to another admin. A rescue they were the only member of goes
 * with them. Refused while they are the only admin of a rescue that has other members, because
 * nobody would be left to run it.
 */
export async function deleteAccount(userId: string): Promise<void> {
  const mine = await withUser(userId, (tx) =>
    tx
      .select({ orgId: memberships.orgId, role: memberships.role, status: memberships.status, name: organizations.name })
      .from(memberships)
      .innerJoin(organizations, eq(organizations.id, memberships.orgId))
      .where(eq(memberships.userId, userId)),
  );

  // Look before touching anything, so a refusal leaves the account exactly as it was.
  const plans: { orgId: string; alone: boolean; heir: string | null }[] = [];
  const stuck: string[] = [];
  for (const m of mine) {
    const others = await withOrg(m.orgId, userId, (tx) =>
      tx
        .select({ userId: memberships.userId, role: memberships.role, status: memberships.status })
        .from(memberships)
        .where(and(eq(memberships.orgId, m.orgId), ne(memberships.userId, userId)))
        .orderBy(asc(memberships.createdAt)),
    );
    const heir = others.find((o) => o.role === 'admin' && o.status === 'active')?.userId ?? null;
    if (others.length > 0 && !heir) stuck.push(m.name);
    plans.push({ orgId: m.orgId, alone: others.length === 0, heir });
  }
  if (stuck.length > 0) {
    throw new HttpError(
      409,
      `You are the only admin of ${stuck.join(' and ')}. Make someone else an admin there first, or write to us and we will close the rescue with you.`,
    );
  }

  for (const plan of plans) {
    if (plan.alone) {
      await globalDb.delete(organizations).where(eq(organizations.id, plan.orgId));
      continue;
    }
    await withOrg(plan.orgId, userId, async (tx) => {
      const freed = await tx
        .update(legs)
        .set({ driverId: null, status: 'open' })
        .where(and(eq(legs.driverId, userId), eq(legs.status, 'filled')))
        .returning({ transportId: legs.transportId });
      await tx
        .update(legOffers)
        .set({ status: 'withdrawn' })
        .where(and(eq(legOffers.userId, userId), inArray(legOffers.status, ['offered', 'accepted'])));
      if (freed.length > 0) {
        await tx
          .update(transports)
          .set({ status: 'recruiting' })
          .where(and(inArray(transports.id, [...new Set(freed.map((f) => f.transportId))]), eq(transports.status, 'scheduled')));
      }
      await tx.update(transports).set({ createdBy: plan.heir! }).where(eq(transports.createdBy, userId));
      await tx.delete(messages).where(eq(messages.userId, userId));
    });
  }

  await endAllSessions(userId);
  await globalDb.delete(users).where(eq(users.id, userId));
}
