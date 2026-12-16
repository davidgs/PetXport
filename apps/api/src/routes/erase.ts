import { dataRequestConfirmSchema, dataRequestSchema, eraseSchema, peopleSearchSchema, type AdminPerson, type DeletionRequest } from '@petxport/shared';
import { and, asc, eq, gt, ilike, inArray, isNotNull, isNull, ne, or } from 'drizzle-orm';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { globalDb, shownName, withOrg, type Tx } from '../db/client.js';
import { deletionRequests, memberships, organizations, shareResponses, users } from '../db/schema.js';
import { env } from '../env.js';
import { hashToken, newToken } from '../lib/auth.js';
import { eraseEverywhere, eraseFromOrg, finishErasure, membershipsOf, offersRemain, type Person } from '../lib/deleteAccount.js';
import { badRequest, notFound, orgCtx, parse, requireAdmin, requirePlatformAdmin, type OrgCtx } from '../lib/http.js';
import { enqueue } from '../lib/jobs.js';
import { notifyMany } from '../notify/index.js';

/**
 * "Delete my data": a person asks on a public page, proves the address is theirs, and an admin
 * carries it out. A rescue's admin deletes what that rescue holds. A platform admin can do that
 * for any rescue, or delete everything at once.
 */

const LINK_DAYS = 7;
const asId = (req: FastifyRequest, key: string) => (req.params as Record<string, string>)[key]!;

const isPlatformAdmin = (u: { email: string; isPlatformAdmin: boolean }) => u.isPlatformAdmin || env.platformAdminEmails.includes(u.email);

async function personByEmail(email: string): Promise<Person> {
  const [user] = await globalDb.select({ id: users.id, name: users.name }).from(users).where(eq(users.email, email));
  return { userId: user?.id ?? null, email, name: user?.name ?? null };
}

async function confirmedRequest(id: string) {
  const [r] = await globalDb
    .select()
    .from(deletionRequests)
    .where(and(eq(deletionRequests.id, id), isNotNull(deletionRequests.confirmedAt)));
  if (!r) throw notFound('That request was not found. It may have been dealt with already.');
  return r;
}

/** The address typed to confirm must be that of the person about to be deleted. */
function checkTyped(req: FastifyRequest, email: string): void {
  if (parse(eraseSchema, req.body).email !== email) throw badRequest('That is not the email address of the person you are deleting.');
}

export async function publicEraseRoutes(app: FastifyInstance): Promise<void> {
  const limit = { config: { rateLimit: { max: env.isTest ? 10_000 : 5, timeWindow: '10 minutes', keyGenerator: (req: FastifyRequest) => `erase:${req.ip}` } } };

  /** Always answers the same way, so it cannot be used to find out who is known here. */
  app.post('/api/data-requests', limit, async (req) => {
    const { email } = parse(dataRequestSchema, req.body);
    const [earlier] = await globalDb.select().from(deletionRequests).where(eq(deletionRequests.email, email));
    // One link an hour to an address, whoever keeps asking; none once it is confirmed and waiting.
    if (earlier && (earlier.confirmedAt || earlier.createdAt.getTime() > Date.now() - 3600_000)) return { ok: true };
    const person = await personByEmail(email);
    if (!person.userId && !(await offersRemain(email))) return { ok: true };
    const token = newToken();
    const values = { tokenHash: hashToken(token), createdAt: new Date() };
    await globalDb.insert(deletionRequests).values({ email, ...values }).onConflictDoUpdate({ target: deletionRequests.email, set: values });
    await enqueue(globalDb, 'email', {
      to: email,
      subject: 'Confirm that you want your PetXport data deleted',
      text: `Hello,\n\nSomeone, hopefully you, asked for everything PetXport holds about this email address to be deleted. Open this link and press the button to confirm. It works for ${LINK_DAYS} days.\n\n${env.appUrl}/delete-my-data/${token}\n\nIf it was not you, ignore this email and nothing will be deleted.`,
    });
    return { ok: true };
  });

  app.post('/api/data-requests/confirm', limit, async (req) => {
    const { token } = parse(dataRequestConfirmSchema, req.body);
    const [request] = await globalDb
      .update(deletionRequests)
      .set({ confirmedAt: new Date(), tokenHash: null })
      .where(
        and(
          eq(deletionRequests.tokenHash, hashToken(token)),
          isNull(deletionRequests.confirmedAt),
          gt(deletionRequests.createdAt, new Date(Date.now() - LINK_DAYS * 86400_000)),
        ),
      )
      .returning();
    if (!request) throw badRequest('This link has expired or was already used. If you confirmed already, there is nothing more to do.');

    const person = await personByEmail(request.email);
    // The admins of each rescue they belong to, and whoever runs the site, who can do all of it.
    for (const m of person.userId ? await membershipsOf(person.userId) : []) {
      await withOrg(m.orgId, null, async (tx) => {
        const [org] = await tx.select({ slug: organizations.slug, disabledAt: organizations.disabledAt }).from(organizations).where(eq(organizations.id, m.orgId));
        if (!org || org.disabledAt) return;
        const admins = await tx
          .select({ userId: memberships.userId })
          .from(memberships)
          .where(and(eq(memberships.orgId, m.orgId), eq(memberships.role, 'admin'), eq(memberships.status, 'active'), ne(memberships.userId, person.userId!)));
        await notifyMany(
          tx,
          admins.map((a) => a.userId),
          {
            orgId: m.orgId,
            kind: 'deletion_request',
            title: 'Someone asked for their data to be deleted',
            body: `A member of ${m.name} has asked for everything held about them to be deleted. Open Settings to see who it is and delete it.`,
            url: `/o/${org.slug}/settings`,
          },
        );
      });
    }
    const platform = await globalDb
      .select({ email: users.email })
      .from(users)
      .where(and(isNotNull(users.emailVerifiedAt), or(eq(users.isPlatformAdmin, true), env.platformAdminEmails.length ? inArray(users.email, env.platformAdminEmails) : undefined)));
    for (const admin of platform) {
      await enqueue(globalDb, 'email', {
        to: admin.email,
        subject: 'A PetXport data deletion request is waiting',
        text: `Someone has confirmed that they want everything held about them to be deleted. Open the platform admin page to see who it is and delete it:\n\n${env.appUrl}/admin`,
      });
    }
    return { ok: true };
  });
}

/** A rescue's own admins, for what their rescue holds. */
export async function eraseRoutes(app: FastifyInstance): Promise<void> {
  /** Confirmed requests from people this rescue knows: its members, and those who offered help from a public page. */
  const waiting = (tx: Tx, c: OrgCtx) =>
    tx
      .select({ id: deletionRequests.id, email: deletionRequests.email, userId: memberships.userId, name: shownName, confirmedAt: deletionRequests.confirmedAt })
      .from(deletionRequests)
      .leftJoin(users, eq(users.email, deletionRequests.email))
      .leftJoin(memberships, and(eq(memberships.userId, users.id), eq(memberships.orgId, c.org.id)))
      .where(
        and(
          isNotNull(deletionRequests.confirmedAt),
          or(isNotNull(memberships.id), inArray(deletionRequests.email, tx.select({ email: shareResponses.email }).from(shareResponses))),
        ),
      )
      .orderBy(asc(deletionRequests.confirmedAt));

  app.get('/deletion-requests', async (req): Promise<DeletionRequest[]> => {
    const c = orgCtx(req);
    requireAdmin(c);
    const rows = await c.db((tx) => waiting(tx, c));
    // The name on an account is only shown for this rescue's own members.
    return rows.map((r) => ({ id: r.id, email: r.email, name: r.userId ? r.name : null, confirmedAt: r.confirmedAt!.toISOString() }));
  });

  const erase = async (c: OrgCtx, person: Person) => {
    if (person.userId === c.user.id) throw badRequest('To delete your own data, use "Delete my account" on your Account security page.');
    await eraseFromOrg(c.org, c.user.id, person);
    await finishErasure(person);
  };

  app.post('/deletion-requests/:id/erase', async (req) => {
    const c = orgCtx(req);
    requireAdmin(c);
    const row = (await c.db((tx) => waiting(tx, c))).find((r) => r.id === asId(req, 'id'));
    if (!row) throw notFound('That request was not found. It may have been dealt with already.');
    checkTyped(req, row.email);
    // Someone with an account who is not on this team is known here only by the offer they sent.
    if (!row.userId) {
      await eraseFromOrg(c.org, c.user.id, { userId: null, email: row.email, name: null });
      await finishErasure(await personByEmail(row.email));
    } else {
      await erase(c, await personByEmail(row.email));
    }
    return { ok: true };
  });

  app.post('/members/:userId/erase', async (req) => {
    const c = orgCtx(req);
    requireAdmin(c);
    const person = await memberOf(c.org.id, asId(req, 'userId'));
    checkTyped(req, person.email);
    await erase(c, person);
    return { ok: true };
  });
}

async function memberOf(orgId: string, userId: string): Promise<Person & { userId: string }> {
  const [person] = await withOrg(orgId, null, (tx) =>
    tx
      .select({ userId: users.id, email: users.email, name: users.name })
      .from(memberships)
      .innerJoin(users, eq(users.id, memberships.userId))
      .where(and(eq(memberships.orgId, orgId), eq(memberships.userId, userId))),
  );
  if (!person) throw notFound('That person is not in this organization.');
  return person;
}

/** Platform admins: any person, in one rescue or altogether. */
export async function adminEraseRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/admin/deletion-requests', async (req): Promise<DeletionRequest[]> => {
    requirePlatformAdmin(req);
    const rows = await globalDb
      .select({ id: deletionRequests.id, email: deletionRequests.email, name: users.name, confirmedAt: deletionRequests.confirmedAt })
      .from(deletionRequests)
      .leftJoin(users, eq(users.email, deletionRequests.email))
      .where(isNotNull(deletionRequests.confirmedAt))
      .orderBy(asc(deletionRequests.confirmedAt));
    return rows.map((r) => ({ ...r, confirmedAt: r.confirmedAt!.toISOString() }));
  });

  app.get('/api/admin/people', async (req): Promise<AdminPerson[]> => {
    requirePlatformAdmin(req);
    const like = `%${parse(peopleSearchSchema, req.query).q.replace(/[\\%_]/g, '\\$&')}%`;
    const found = await globalDb
      .select()
      .from(users)
      .where(or(ilike(users.email, like), ilike(users.name, like)))
      .orderBy(asc(users.name))
      .limit(20);
    const out: AdminPerson[] = [];
    for (const u of found) {
      const rescues: AdminPerson['rescues'] = [];
      for (const m of await membershipsOf(u.id)) {
        const others = await withOrg(m.orgId, null, (tx) =>
          tx.select({ id: memberships.id }).from(memberships).where(and(eq(memberships.orgId, m.orgId), ne(memberships.userId, u.id))).limit(1),
        );
        rescues.push({ ...m, alone: others.length === 0 });
      }
      out.push({ userId: u.id, name: u.name, email: u.email, isPlatformAdmin: isPlatformAdmin(u), rescues });
    }
    return out;
  });

  const eraseAll = async (person: Person) => {
    if (person.userId) {
      const [user] = await globalDb.select().from(users).where(eq(users.id, person.userId));
      if (user && isPlatformAdmin(user)) throw badRequest('A platform admin account cannot be deleted from here.');
    }
    await eraseEverywhere(person);
  };

  app.post('/api/admin/deletion-requests/:id/erase', async (req) => {
    requirePlatformAdmin(req);
    const request = await confirmedRequest(asId(req, 'id'));
    checkTyped(req, request.email);
    await eraseAll(await personByEmail(request.email));
    return { ok: true };
  });

  /** For someone who has changed their mind. Nothing is deleted except the request. */
  app.delete('/api/admin/deletion-requests/:id', async (req) => {
    requirePlatformAdmin(req);
    const request = await confirmedRequest(asId(req, 'id'));
    await globalDb.delete(deletionRequests).where(eq(deletionRequests.id, request.id));
    return { ok: true };
  });

  app.post('/api/admin/people/:userId/erase', async (req) => {
    requirePlatformAdmin(req);
    const [user] = await globalDb.select({ userId: users.id, email: users.email, name: users.name }).from(users).where(eq(users.id, asId(req, 'userId')));
    if (!user) throw notFound();
    checkTyped(req, user.email);
    await eraseAll(user);
    return { ok: true };
  });

  app.post('/api/admin/orgs/:orgId/members/:userId/erase', async (req) => {
    const admin = requirePlatformAdmin(req);
    const [org] = await globalDb.select().from(organizations).where(eq(organizations.id, asId(req, 'orgId')));
    if (!org) throw notFound();
    const person = await memberOf(org.id, asId(req, 'userId'));
    checkTyped(req, person.email);
    await eraseFromOrg(org, admin.id, person);
    await finishErasure(person);
    return { ok: true };
  });
}
