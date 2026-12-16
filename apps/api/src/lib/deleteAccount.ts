import { and, asc, eq, inArray, isNotNull, ne, sql } from 'drizzle-orm';
import { globalDb, withOrg, withUser, type Tx } from '../db/client.js';
import {
  authTokens,
  deletionRequests,
  driverProfiles,
  joinRequests,
  legOffers,
  legPhotos,
  legPositions,
  legs,
  memberships,
  messageReads,
  messages,
  notifications,
  organizations,
  shareResponses,
  transportRequests,
  transports,
  users,
  vehicles,
} from '../db/schema.js';
import { env } from '../env.js';
import { endAllSessions } from './auth.js';
import { HttpError } from './http.js';
import { evictUser } from './hub.js';
import { enqueue } from './jobs.js';

/**
 * Deleting what is held about a person, from one rescue or altogether.
 *
 * What belongs to a rescue stays with the rescue, without the person's name on it: legs they had
 * agreed to drive are opened again, finished legs no longer say who drove, and transports they
 * created pass to another admin.
 */

/** `userId` is null for someone with no account, known only by an offer sent from a public page. */
export interface Person {
  userId: string | null;
  email: string;
  name: string | null;
}

/** By address, not name: a rescue may know them under another name than the one on their account. */
const who = (p: Person) => p.email;

/** Who takes over the transports a person created. Null when no other active admin is left. */
async function heirIn(tx: Tx, orgId: string, userId: string): Promise<{ alone: boolean; heir: string | null }> {
  const others = await tx
    .select({ userId: memberships.userId, role: memberships.role, status: memberships.status })
    .from(memberships)
    .where(and(eq(memberships.orgId, orgId), ne(memberships.userId, userId)))
    .orderBy(asc(memberships.createdAt));
  return { alone: others.length === 0, heir: others.find((o) => o.role === 'admin' && o.status === 'active')?.userId ?? null };
}

async function refuseWhileDriving(tx: Tx, p: Person): Promise<void> {
  const [driving] = await tx.select({ id: legs.id }).from(legs).where(and(eq(legs.driverId, p.userId!), eq(legs.status, 'in_progress')));
  if (driving) throw new HttpError(409, `${who(p)} is driving a leg right now. Wait until the animals have been handed over.`);
}

/**
 * Notices already sent to other people. Those that begin with the name ("Pat Lee in …") carry the
 * person's own words, a chat message or a note, so they go. In the rest only the name does.
 */
async function forgetInNotices(tx: Tx, names: (string | null)[]): Promise<void> {
  for (const name of new Set(names)) {
    if (!name) continue;
    // A small letter must follow, so deleting "Dan" leaves what "Dan Smith" sent.
    const opens = (text: typeof notifications.title | typeof notifications.body) =>
      sql`(starts_with(${text}, ${`${name} `}::text) and substr(${text}, length(${name}::text) + 2, 1) ~ '[a-z]')`;
    await tx.delete(notifications).where(sql`${opens(notifications.title)} or ${opens(notifications.body)}`);
    // Very short names are left alone here: replacing "Al" would garble unrelated words.
    if (name.length < 4) continue;
    await tx
      .update(notifications)
      .set({ title: sql`replace(${notifications.title}, ${name}::text, 'someone who left')`, body: sql`replace(${notifications.body}, ${name}::text, 'someone who left')` })
      .where(sql`position(${name}::text in ${notifications.title} || ' ' || ${notifications.body}) > 0`);
  }
}

/** Offers of help sent under this address from this rescue's public pages. */
async function wipeOffersOfHelp(tx: Tx, email: string): Promise<void> {
  const gone = await tx.delete(shareResponses).where(eq(shareResponses.email, email)).returning({ name: shareResponses.name });
  await forgetInNotices(tx, gone.map((g) => g.name));
}

/** Removes every trace of the person inside one organization. The caller has settled who inherits. */
async function wipeInOrg(tx: Tx, orgId: string, p: Person, heir: string | null): Promise<void> {
  await wipeOffersOfHelp(tx, p.email);
  if (!p.userId) return;
  const { userId } = p;
  const freed = await tx
    .update(legs)
    .set({ driverId: null, vehicleId: null, status: 'open' })
    .where(and(eq(legs.driverId, userId), eq(legs.status, 'filled')))
    .returning({ transportId: legs.transportId });
  if (freed.length > 0) {
    await tx
      .update(transports)
      .set({ status: 'recruiting' })
      .where(and(inArray(transports.id, [...new Set(freed.map((f) => f.transportId))]), eq(transports.status, 'scheduled')));
  }
  await tx.update(legs).set({ driverId: null, vehicleId: null }).where(eq(legs.driverId, userId));
  if (heir) await tx.update(transports).set({ createdBy: heir }).where(eq(transports.createdBy, userId));
  await tx.update(legPhotos).set({ userId: null }).where(eq(legPhotos.userId, userId));
  for (const table of [legOffers, legPositions, transportRequests, messageReads, messages, notifications, joinRequests, vehicles, driverProfiles]) {
    await tx.delete(table).where(eq(table.userId, userId));
  }
  await tx.delete(authTokens).where(and(eq(authTokens.userId, userId), eq(authTokens.inviteOrgId, orgId)));
  const [gone] = await tx
    .delete(memberships)
    .where(and(eq(memberships.orgId, orgId), eq(memberships.userId, userId)))
    .returning({ displayName: memberships.displayName });
  await forgetInNotices(tx, [p.name, gone?.displayName ?? null]);
}

/** Deletes what one rescue holds about a person and takes them off its team. Their account, if they use it elsewhere, is untouched. */
export async function eraseFromOrg(org: { id: string; name: string }, actorId: string, p: Person): Promise<void> {
  await withOrg(org.id, actorId, async (tx) => {
    if (!p.userId) return wipeInOrg(tx, org.id, p, null);
    // Locked, so two admins removing each other at the same moment cannot leave none.
    await tx
      .select({ id: memberships.id })
      .from(memberships)
      .where(and(eq(memberships.orgId, org.id), eq(memberships.role, 'admin')))
      .for('update');
    const { alone, heir } = await heirIn(tx, org.id, p.userId);
    if (alone) throw new HttpError(409, `${who(p)} is the only person in ${org.name}. Delete all their data instead, which deletes the rescue too.`);
    if (!heir) throw new HttpError(409, `${who(p)} is the only admin of ${org.name}. Someone else there has to be made an admin first.`);
    await refuseWhileDriving(tx, p);
    await wipeInOrg(tx, org.id, p, heir);
  });
  if (p.userId) evictUser(p.userId);
}

/** Offers of help sent under this address, in any rescue. Each rescue is looked at inside its own scope. */
async function inEveryOrg<T>(fn: (tx: Tx) => Promise<T>): Promise<T[]> {
  const out: T[] = [];
  for (const org of await globalDb.select({ id: organizations.id }).from(organizations)) out.push(await withOrg(org.id, null, fn));
  return out;
}

/** Whether any rescue still has an offer of help from this address. */
export async function offersRemain(email: string): Promise<boolean> {
  const found = await inEveryOrg((tx) => tx.select({ id: shareResponses.id }).from(shareResponses).where(eq(shareResponses.email, email)).limit(1));
  return found.some((rows) => rows.length > 0);
}

/** What is left outside the rescues' own spaces, for someone with or without an account. */
async function wipeEverywhereElse(email: string): Promise<void> {
  await inEveryOrg((tx) => wipeOffersOfHelp(tx, email));
  // Unsent mail to them, and the address in the record of a failed one.
  await globalDb.execute(sql`delete from jobs where payload->>'to' = ${email}`);
  await globalDb.execute(sql`update jobs set last_error = null where position(${email} in last_error) > 0`);
  await globalDb.delete(deletionRequests).where(eq(deletionRequests.email, email));
}

/**
 * Removes a person's account and everything held about them in every rescue. A rescue they were
 * the only member of goes with them. Refused while they are the only admin of a rescue that has
 * other members, because nobody would be left to run it.
 */
export async function deleteAccount(userId: string, by: 'self' | 'admin' = 'self'): Promise<void> {
  const [user] = await globalDb.select().from(users).where(eq(users.id, userId));
  if (!user) return;
  const person: Person = { userId, email: user.email, name: user.name };
  const mine = await membershipsOf(userId);

  // Look before touching anything, so a refusal leaves the account exactly as it was.
  const plans: { orgId: string; alone: boolean; heir: string | null }[] = [];
  const stuck: string[] = [];
  for (const m of mine) {
    const { alone, heir } = await withOrg(m.orgId, userId, async (tx) => {
      if (by === 'admin') await refuseWhileDriving(tx, person);
      return heirIn(tx, m.orgId, userId);
    });
    if (!alone && !heir) stuck.push(m.name);
    plans.push({ orgId: m.orgId, alone, heir });
  }
  if (stuck.length > 0) {
    throw new HttpError(
      409,
      by === 'self'
        ? `You are the only admin of ${stuck.join(' and ')}. Make someone else an admin there first, or write to us and we will close the rescue with you.`
        : `${who(person)} is the only admin of ${stuck.join(' and ')}. Someone else there has to be made an admin first.`,
    );
  }

  for (const plan of plans) {
    if (plan.alone) await globalDb.delete(organizations).where(eq(organizations.id, plan.orgId));
    else await withOrg(plan.orgId, userId, (tx) => wipeInOrg(tx, plan.orgId, person, plan.heir));
  }

  await endAllSessions(userId);
  await wipeEverywhereElse(user.email);
  await globalDb.delete(users).where(eq(users.id, userId));
}

export function membershipsOf(userId: string) {
  return withUser(userId, (tx) =>
    tx
      .select({ orgId: memberships.orgId, role: memberships.role, status: memberships.status, name: organizations.name })
      .from(memberships)
      .innerJoin(organizations, eq(organizations.id, memberships.orgId))
      .where(eq(memberships.userId, userId))
      .orderBy(organizations.name),
  );
}

/** Tells someone it is done. Sent last, and not kept once delivered. */
async function sayDone(email: string): Promise<void> {
  await enqueue(globalDb, 'email', {
    to: email,
    subject: 'Your PetXport data has been deleted',
    text: `Hello,\n\nEverything PetXport held about you has been deleted: your account if you had one, your profile, pictures, vehicles, messages and any offers of help you sent. It cannot be brought back.\n\nRecords of transports you took part in may be kept by the rescue without your name. This is the last email you will get from us.\n\n${env.appUrl}`,
  });
}

/** A platform admin deleting everything about a person. */
export async function eraseEverywhere(p: Person): Promise<void> {
  if (!p.userId) {
    await wipeEverywhereElse(p.email);
    return sayDone(p.email);
  }
  const [user] = await globalDb.select({ verified: users.emailVerifiedAt }).from(users).where(eq(users.id, p.userId));
  await deleteAccount(p.userId, 'admin');
  // Someone who was only ever on a rescue's list has never heard from us, and need not now.
  if (user?.verified) await sayDone(p.email);
}

/**
 * After one rescue has deleted its part: when no rescue has anything left, the account goes too,
 * but only if the person asked for that themself or never took the account up. A rescue can put
 * anyone's address on its list, so its say alone must not be enough to delete somebody's account.
 */
export async function finishErasure(p: Person): Promise<void> {
  const [request] = await globalDb
    .select({ id: deletionRequests.id })
    .from(deletionRequests)
    .where(and(eq(deletionRequests.email, p.email), isNotNull(deletionRequests.confirmedAt)));
  if (!p.userId) {
    if (request && !(await offersRemain(p.email))) await eraseEverywhere(p);
    return;
  }
  const [user] = await globalDb.select().from(users).where(eq(users.id, p.userId));
  if (!user || user.isPlatformAdmin || env.platformAdminEmails.includes(user.email)) return;
  if (!request && user.emailVerifiedAt) return;
  if ((await membershipsOf(user.id)).length > 0) return;
  if (request && (await offersRemain(user.email))) return;
  await eraseEverywhere(p);
}
