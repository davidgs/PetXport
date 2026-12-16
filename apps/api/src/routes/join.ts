import { joinRequestSchema, rescueSearchSchema, type JoinRequest, type MyJoinRequest, type PublicRescue } from '@petxport/shared';
import { and, asc, eq, ilike, inArray, isNull, ne, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { globalDb, withOrg, withUser, type Tx } from '../db/client.js';
import { driverProfiles, joinRequests, memberships, orgLogos, organizations, users } from '../db/schema.js';
import { env } from '../env.js';
import { HttpError, badRequest, notFound, orgCtx, parse, requireManage, requireUser, type OrgRow } from '../lib/http.js';
import { enqueue } from '../lib/jobs.js';
import { notify, notifyMany } from '../notify/index.js';
import { carryPhoneToProfile } from './auth.js';
import { sendPhoto } from './orgs.js';

/**
 * Asking to join a rescue.
 *
 * A rescue decides whether this is possible at all (Settings): off, only for people who have its
 * join link, or for anyone, in which case its name and logo can be found by searching. A request
 * tells the coordinators who is asking and opens nothing; only their approval makes the person a
 * member, and always as a driver.
 */

const DAY = 86400_000;
/** How many rescues one person can be waiting to hear from at once. */
const MAX_WAITING = 5;
/** How long a declined request stands before the person may ask the same rescue again. */
const DECLINED_DAYS = 30;

/** A rescue that takes requests, by its web address name. The same nothing for "no such rescue" and "not taking requests". */
export async function findJoinable(slug: string): Promise<OrgRow | null> {
  const [org] = await globalDb
    .select()
    .from(organizations)
    .where(and(eq(organizations.slug, slug.toLowerCase()), isNull(organizations.disabledAt), ne(organizations.joinRequests, 'off')));
  return org ?? null;
}

async function publicRescue(org: OrgRow): Promise<PublicRescue> {
  const [logo] = await withOrg(org.id, null, (tx) => tx.select({ updatedAt: orgLogos.updatedAt }).from(orgLogos).where(eq(orgLogos.orgId, org.id)));
  return { slug: org.slug, name: org.name, logo: logo ? `/api/public/rescues/${org.slug}/logo?v=${logo.updatedAt.getTime()}` : null };
}

/** Records the request and tells the coordinators. Throws, with words for the person asking, when it cannot be sent. */
export async function requestToJoin(org: OrgRow, user: { id: string; name: string }, message: string | null): Promise<void> {
  const waiting = await withUser(user.id, (tx) =>
    tx
      .select({ orgId: joinRequests.orgId })
      .from(joinRequests)
      .where(and(eq(joinRequests.userId, user.id), eq(joinRequests.status, 'new'))),
  );
  if (waiting.length >= MAX_WAITING && !waiting.some((w) => w.orgId === org.id)) {
    throw badRequest(`You are waiting to hear from ${MAX_WAITING} rescues already. Withdraw one of those requests to ask another.`);
  }
  await withOrg(org.id, user.id, async (tx) => {
    const [member] = await tx
      .select({ status: memberships.status })
      .from(memberships)
      .where(and(eq(memberships.orgId, org.id), eq(memberships.userId, user.id)));
    if (member?.status === 'active') throw new HttpError(409, `You are already part of ${org.name}.`);
    if (member?.status === 'invited') throw new HttpError(409, `${org.name} has already invited you. Press Join next to its name on your list of rescues.`);
    const contactDirectly = new HttpError(409, `${org.name} cannot take your request here. Please contact them directly.`);
    if (member) throw contactDirectly;

    const now = new Date();
    const [created] = await tx
      .insert(joinRequests)
      .values({ orgId: org.id, userId: user.id, message, createdAt: now })
      .onConflictDoNothing()
      .returning({ id: joinRequests.id });
    if (!created) {
      const [earlier] = await tx
        .select()
        .from(joinRequests)
        .where(and(eq(joinRequests.orgId, org.id), eq(joinRequests.userId, user.id)))
        .for('update');
      if (!earlier) throw notFound();
      if (earlier.status === 'declined' && now.getTime() - (earlier.decidedAt?.getTime() ?? 0) < DECLINED_DAYS * DAY) throw contactDirectly;
      // Asking again soon after withdrawing puts the request back, without telling everyone a second time.
      const tell = earlier.status !== 'new' && now.getTime() - earlier.createdAt.getTime() > DAY;
      await tx
        .update(joinRequests)
        .set({ message, status: 'new', decidedAt: null, ...(tell ? { createdAt: now } : {}) })
        .where(eq(joinRequests.id, earlier.id));
      if (!tell) return;
    }
    const managers = await tx
      .select({ userId: memberships.userId })
      .from(memberships)
      .where(and(eq(memberships.orgId, org.id), eq(memberships.status, 'active'), inArray(memberships.role, ['admin', 'coordinator'])));
    await notifyMany(
      tx,
      managers.map((m) => m.userId),
      {
        orgId: org.id,
        kind: 'join_request',
        title: `${user.name} asked to join as a driver`,
        body: `${user.name} has a PetXport account and would like to drive for ${org.name}. Open the Drivers page to see their details and approve or decline.`,
        url: `/o/${org.slug}/drivers`,
      },
    );
  });
}

/** Sends the request chosen at sign-up, now that the address is confirmed. Never stands in the way of confirming it. */
export async function sendPendingJoin(user: typeof users.$inferSelect): Promise<void> {
  if (!user.pendingJoinOrgId) return;
  await globalDb.update(users).set({ pendingJoinOrgId: null, pendingJoinMessage: null }).where(eq(users.id, user.id));
  const [org] = await globalDb.select().from(organizations).where(eq(organizations.id, user.pendingJoinOrgId));
  // The rescue may have stopped taking requests, or invited them, in the meantime.
  if (!org || org.disabledAt || org.joinRequests === 'off') return;
  await requestToJoin(org, user, user.pendingJoinMessage).catch((err) => {
    if (!(err instanceof HttpError)) console.error('A join request chosen at sign-up could not be sent:', err);
  });
}

export async function publicJoinRoutes(app: FastifyInstance): Promise<void> {
  const looking = { config: { rateLimit: { max: env.isTest ? 100_000 : 60, timeWindow: '1 minute' } } };

  /** Finds rescues that chose to be listed, by part of their name. */
  app.get('/api/public/rescues', looking, async (req): Promise<PublicRescue[]> => {
    const { q } = parse(rescueSearchSchema, req.query);
    const rows = await globalDb
      .select()
      .from(organizations)
      .where(and(eq(organizations.joinRequests, 'listed'), isNull(organizations.disabledAt), ilike(organizations.name, `%${q.replace(/[\\%_]/g, '\\$&')}%`)))
      .orderBy(asc(organizations.name))
      .limit(10);
    return Promise.all(rows.map(publicRescue));
  });

  /** One rescue, for someone who followed its join link. */
  app.get('/api/public/rescues/:slug', looking, async (req): Promise<PublicRescue> => {
    const org = await findJoinable((req.params as { slug: string }).slug);
    if (!org) throw notFound('This rescue is not taking requests to join here. Please contact them directly.');
    return publicRescue(org);
  });

  app.get('/api/public/rescues/:slug/logo', async (req, reply) => {
    const org = await findJoinable((req.params as { slug: string }).slug);
    if (!org) throw notFound();
    const [logo] = await withOrg(org.id, null, (tx) => tx.select().from(orgLogos).where(eq(orgLogos.orgId, org.id)));
    if (!logo) throw notFound();
    // Not kept for a year like inside the app: the rescue can stop being listed.
    return sendPhoto(reply, logo).header('Cache-Control', 'public, max-age=3600');
  });

  // ----- the person asking -----

  app.get('/api/join-requests', async (req): Promise<MyJoinRequest[]> => {
    const user = requireUser(req);
    const rows = await withUser(user.id, (tx) =>
      tx
        .select({ slug: organizations.slug, orgName: organizations.name, createdAt: joinRequests.createdAt })
        .from(joinRequests)
        .innerJoin(organizations, eq(organizations.id, joinRequests.orgId))
        .where(and(eq(joinRequests.userId, user.id), eq(joinRequests.status, 'new'), isNull(organizations.disabledAt)))
        .orderBy(asc(organizations.name)),
    );
    return rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() }));
  });

  app.post('/api/join-requests', { config: { rateLimit: { max: env.isTest ? 100_000 : 10, timeWindow: '10 minutes' } } }, async (req) => {
    const user = requireUser(req);
    const { slug, message } = parse(joinRequestSchema, req.body);
    const org = await findJoinable(slug);
    if (!org) throw notFound('This rescue is not taking requests to join here. Please contact them directly.');
    await requestToJoin(org, user, message);
    return { ok: true };
  });

  app.delete('/api/join-requests/:slug', async (req) => {
    const user = requireUser(req);
    const [org] = await globalDb.select({ id: organizations.id }).from(organizations).where(eq(organizations.slug, (req.params as { slug: string }).slug));
    if (org) {
      await withOrg(org.id, user.id, (tx) =>
        tx
          .update(joinRequests)
          .set({ status: 'withdrawn' })
          .where(and(eq(joinRequests.orgId, org.id), eq(joinRequests.userId, user.id), eq(joinRequests.status, 'new'))),
      );
    }
    return { ok: true };
  });
}

/** Takes a waiting request, locked so that two coordinators cannot answer it at the same moment. */
async function takeWaiting(tx: Tx, id: string) {
  const [r] = await tx.select().from(joinRequests).where(eq(joinRequests.id, id)).for('update');
  if (!r || r.status === 'withdrawn') throw notFound('That request was not found. They may have withdrawn it.');
  if (r.status !== 'new') throw new HttpError(409, `That request was already ${r.status}.`);
  const [person] = await tx.select().from(users).where(eq(users.id, r.userId));
  if (!person) throw notFound();
  return { r, person };
}

/** Coordinators' side: who is asking, and the answer. */
export async function joinRoutes(app: FastifyInstance): Promise<void> {
  app.get('/join-requests', async (req): Promise<JoinRequest[]> => {
    const c = orgCtx(req);
    requireManage(c);
    const rows = await c.db((tx) =>
      tx
        .select({ id: joinRequests.id, name: users.name, email: users.email, phone: users.contactPhone, message: joinRequests.message, createdAt: joinRequests.createdAt })
        .from(joinRequests)
        .innerJoin(users, eq(users.id, joinRequests.userId))
        .where(eq(joinRequests.status, 'new'))
        .orderBy(asc(joinRequests.createdAt)),
    );
    return rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() }));
  });

  app.post('/join-requests/:id/approve', async (req) => {
    const c = orgCtx(req);
    requireManage(c);
    const { id } = req.params as { id: string };
    return c.db(async (tx) => {
      const { r, person } = await takeWaiting(tx, id);
      const [member] = await tx
        .insert(memberships)
        .values({ orgId: c.org.id, userId: person.id, role: 'driver', status: 'active' })
        // Invited since they asked: both sides have now said yes. Someone removed is not let back in this way.
        .onConflictDoUpdate({ target: [memberships.orgId, memberships.userId], set: { status: 'active' }, setWhere: sql`${memberships.status} <> 'disabled'` })
        .returning({ role: memberships.role });
      if (!member) throw badRequest('That person was removed from this organization. An admin can restore them in Settings.');
      await carryPhoneToProfile(tx, c.org.id, person.id, member.role, {
        phone: person.contactPhone,
        smsOptIn: Boolean(person.smsConsentAt),
        explicit: false,
      });
      await tx.insert(driverProfiles).values({ orgId: c.org.id, userId: person.id }).onConflictDoNothing();
      await tx.update(joinRequests).set({ status: 'approved', decidedAt: new Date() }).where(eq(joinRequests.id, r.id));
      await notify(tx, {
        orgId: c.org.id,
        userId: person.id,
        kind: 'join_approved',
        title: `You are now a driver for ${c.org.name}`,
        body: `${c.org.name} approved your request to join. Add your home town and vehicle to your profile so they can ask you about legs near you.`,
        url: `/o/${c.org.slug}/profile?welcome=1`,
      });
      return { userId: person.id };
    });
  });

  app.post('/join-requests/:id/decline', async (req) => {
    const c = orgCtx(req);
    requireManage(c);
    const { id } = req.params as { id: string };
    return c.db(async (tx) => {
      const { r, person } = await takeWaiting(tx, id);
      await tx.update(joinRequests).set({ status: 'declined', decidedAt: new Date() }).where(eq(joinRequests.id, r.id));
      await enqueue(tx, 'email', {
        to: person.email,
        subject: `Your request to join ${c.org.name}`,
        text: `Hi ${person.name},\n\nThank you for offering to drive for ${c.org.name}. They are not able to add you to their team on PetXport at the moment. If you have questions, please contact them directly.\n\nYour PetXport account still works, and you can ask to join another rescue here:\n\n${env.appUrl}/app`,
      });
      return { ok: true };
    });
  });
}
