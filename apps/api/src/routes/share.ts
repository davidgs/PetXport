import { randomBytes } from 'node:crypto';
import {
  shareResponseSchema,
  shareSettingsSchema,
  type DriverProfileInput,
  type PublicTransport,
  type ShareResponse,
  type ShareResponseStatus,
  type ShareSettings,
  type ShareState,
} from '@petxport/shared';
import { and, asc, desc, eq, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { globalDb, withOrg, type Tx } from '../db/client.js';
import { animalPhotos, driverProfiles, legs, organizations, shareResponses, transportAnimals, transportRequests, transports } from '../db/schema.js';
import { env } from '../env.js';
import { badRequest, notFound, orgCtx, parse, requireManage, type OrgCtx, type OrgRow } from '../lib/http.js';
import { notify } from '../notify/index.js';
import { getProvider } from '../routing/index.js';
import { saveProfile } from './drivers.js';
import { addMember, sendInvite, sendPhoto } from './orgs.js';

/**
 * A transport's public "drivers needed" page, for posting on Facebook and the like.
 *
 * Switched on per transport by a coordinator. A stranger sees the animals' names and
 * pictures, the towns, the date and which legs are open: no addresses, phone numbers, driver
 * names, notes or chat. They can offer to help, which only tells the coordinator; nobody
 * outside gets any further without being invited the usual way.
 */

type TransportRow = typeof transports.$inferSelect;
type LegRow = typeof legs.$inferSelect;

const MAX_RESPONSES = 200;

export const shareUrl = (slug: string, token: string) => `${env.appUrl}/s/${slug}/${token}`;

function stateOf(t: TransportRow, legRows: LegRow[]): ShareState {
  if (t.status === 'completed' || t.status === 'cancelled') return 'closed';
  return legRows.some((l) => l.status === 'open') ? 'open' : 'filled';
}

/**
 * "Charlotte, NC" out of a place's own name, when the name ends that way:
 * "412 Oak St, Charlotte, NC 28202, USA" and "Near Brunswick County, VA" both do. Null otherwise.
 */
export function townFromName(name: string): string | null {
  const parts = name
    .replace(/^near\s+/i, '')
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  if (/^(usa?|united states( of america)?|canada)$/i.test(parts.at(-1) ?? '')) parts.pop();
  const state = (parts.pop() ?? '').replace(/\s+[A-Z]?\d[\dA-Z -]*$/i, '');
  const town = parts.pop() ?? '';
  // A two-letter state and a town with no numbers in it; anything else might be a street or a building.
  if (!/^[A-Z]{2}$/.test(state) || !town || /\d/.test(town)) return null;
  return `${town}, ${state}`.slice(0, 120);
}

/** The town a place is in: from its name if that says, otherwise from the map. Null if neither can tell. */
async function townOf(place: { name: string; lat: number; lng: number }): Promise<string | null> {
  const fromName = townFromName(place.name);
  if (fromName) return fromName;
  const label = await getProvider()
    .reverseGeocode(place)
    .catch((err: unknown) => {
      console.warn(`Could not look up a town for a shared transport: ${err instanceof Error ? err.message : String(err)}`);
      return null;
    });
  return label?.slice(0, 120) || null;
}

/** An earlier version stored these words when the lookup failed; they count as nothing stored. */
const stored = (v: string | null) => (v && v !== 'Pickup place' && v !== 'Destination' ? v : null);
const originOf = (t: TransportRow) => stored(t.shareOrigin) ?? townFromName(t.originName) ?? 'Pickup place';
const destOf = (t: TransportRow) => stored(t.shareDest) ?? townFromName(t.destName) ?? 'Destination';

const pointKey = (lat: number, lng: number) => `${lat.toFixed(4)},${lng.toFixed(4)}`;

/**
 * The town at each hand-off, looked up once and remembered. The public page names towns only:
 * a hand-off's own name can be a street address.
 */
async function handoffTowns(orgId: string, t: TransportRow, legRows: LegRow[]): Promise<Record<string, string>> {
  const known = t.shareTowns;
  const missing = legRows.slice(0, -1).filter((l) => !known[pointKey(l.endLat, l.endLng)]);
  if (missing.length === 0) return known;
  const found: Record<string, string> = {};
  for (const l of missing) {
    const town = await townOf({ name: l.endName, lat: l.endLat, lng: l.endLng });
    if (town) found[pointKey(l.endLat, l.endLng)] = town;
  }
  if (Object.keys(found).length === 0) return known;
  // Only the points on the current route are kept, so the list cannot grow as hand-offs are moved.
  const current = new Set(legRows.slice(0, -1).map((l) => pointKey(l.endLat, l.endLng)));
  const towns = Object.fromEntries(Object.entries({ ...known, ...found }).filter(([k]) => current.has(k)));
  await withOrg(orgId, null, (tx) => tx.update(transports).set({ shareTowns: towns }).where(eq(transports.id, t.id)));
  return towns;
}

/** The shared transport behind a public address, with its organization; null for anything else. */
async function findShared(slug: string, token: string): Promise<{ org: OrgRow; t: TransportRow; legRows: LegRow[] } | null> {
  if (!/^[A-Za-z0-9_-]{12,40}$/.test(token)) return null;
  const [org] = await globalDb.select().from(organizations).where(eq(organizations.slug, slug));
  if (!org || org.disabledAt) return null;
  return withOrg(org.id, null, async (tx) => {
    const [t] = await tx.select().from(transports).where(and(eq(transports.shareToken, token), eq(transports.shareEnabled, true)));
    if (!t) return null;
    const legRows = await tx.select().from(legs).where(eq(legs.transportId, t.id)).orderBy(asc(legs.seq));
    return { org, t, legRows };
  });
}

/** Only this much of a transport ever leaves the organization. */
export async function publicView(slug: string, token: string): Promise<PublicTransport | null> {
  const found = await findShared(slug, token);
  if (!found) return null;
  const { org, t, legRows } = found;
  const state = stateOf(t, legRows);
  const origin = originOf(t);
  const destination = destOf(t);
  const towns = state === 'closed' ? {} : await handoffTowns(org.id, t, legRows);
  const stop = (i: number) => {
    const l = legRows[i]!;
    return towns[pointKey(l.endLat, l.endLng)] ?? `Hand-off ${i + 1}`;
  };
  const animals =
    state === 'closed'
      ? []
      : await withOrg(org.id, null, (tx) => tx.select().from(transportAnimals).where(eq(transportAnimals.transportId, t.id)).orderBy(asc(transportAnimals.createdAt)));
  return {
    orgName: org.name,
    state,
    title: t.title,
    origin,
    destination,
    departAt: t.departAt.toISOString(),
    timezone: org.timezone,
    animals: animals.map((a) => ({
      name: a.name,
      species: a.species,
      breed: a.breed,
      size: a.size,
      photo: a.photoUpdatedAt ? `/api/public/s/${slug}/${token}/animals/${a.id}/photo?v=${a.photoUpdatedAt.getTime()}` : null,
    })),
    // Once it is over there is nothing left to offer for, so the legs are not listed.
    legs:
      state === 'closed'
        ? []
        : legRows.map((l, i) => ({
            id: l.id,
            seq: l.seq,
            // Towns only, at the ends and at every hand-off.
            from: i === 0 ? origin : stop(i - 1),
            to: i === legRows.length - 1 ? destination : stop(i),
            departAt: l.departAt.toISOString(),
            arriveAt: l.arriveAt.toISOString(),
            distanceM: l.distanceM,
            durationS: l.durationS,
            open: l.status === 'open',
          })),
  };
}

export async function publicShareRoutes(app: FastifyInstance): Promise<void> {
  const params = (req: { params: unknown }) => req.params as { slug: string; token: string };

  app.get('/api/public/s/:slug/:token', async (req): Promise<PublicTransport> => {
    const { slug, token } = params(req);
    const view = await publicView(slug, token);
    if (!view) throw notFound('This link is no longer active.');
    return view;
  });

  /** An animal's picture, for the page and for the preview card a social network draws. */
  app.get('/api/public/s/:slug/:token/animals/:animalId/photo', async (req, reply) => {
    const { slug, token } = params(req);
    const { animalId } = req.params as { animalId: string };
    const found = await findShared(slug, token);
    if (!found || stateOf(found.t, found.legRows) === 'closed') throw notFound();
    const [photo] = await withOrg(found.org.id, null, (tx) =>
      tx
        .select({ contentType: animalPhotos.contentType, data: animalPhotos.data })
        .from(animalPhotos)
        .innerJoin(transportAnimals, eq(transportAnimals.id, animalPhotos.animalId))
        .where(and(eq(animalPhotos.animalId, animalId), eq(transportAnimals.transportId, found.t.id))),
    );
    if (!photo) throw notFound();
    // Not kept for a year like the pictures inside the app: sharing can be switched off.
    return sendPhoto(reply, photo).header('Cache-Control', 'public, max-age=3600');
  });

  /** Someone offering to help. It reaches the transport's coordinator and goes no further. */
  app.post('/api/public/s/:slug/:token/offers', { config: { rateLimit: { max: env.isTest ? 100_000 : 5, timeWindow: '10 minutes', keyGenerator: (req) => `share:${req.ip}` } } }, async (req) => {
    const { slug, token } = params(req);
    const input = parse(shareResponseSchema, req.body);
    const found = await findShared(slug, token);
    if (!found) throw notFound('This link is no longer active.');
    const { org, t, legRows } = found;
    if (stateOf(t, legRows) !== 'open') throw badRequest('This transport is no longer looking for drivers. Thank you for offering.');
    // A script that fills in every field gets a polite answer and nothing is kept.
    if (input.website) return { ok: true };
    const open = new Set(legRows.filter((l) => l.status === 'open').map((l) => l.id));
    const legIds = [...new Set(input.legIds)].filter((id) => open.has(id));
    await withOrg(org.id, null, async (tx) => {
      const [{ n } = { n: 0 }] = await tx.select({ n: sql<number>`count(*)::int` }).from(shareResponses).where(eq(shareResponses.transportId, t.id));
      if (n >= MAX_RESPONSES) throw badRequest('This transport has had a great many offers already. Please contact the rescue directly.');
      // The same person pressing the button twice updates their offer.
      const [earlier] = await tx
        .select({ id: shareResponses.id, status: shareResponses.status })
        .from(shareResponses)
        .where(and(eq(shareResponses.transportId, t.id), eq(shareResponses.email, input.email)));
      if (earlier) {
        if (earlier.status === 'new') await tx.update(shareResponses).set({ name: input.name, phone: input.phone, message: input.message, legIds }).where(eq(shareResponses.id, earlier.id));
        return;
      }
      await tx.insert(shareResponses).values({ orgId: org.id, transportId: t.id, name: input.name, email: input.email, phone: input.phone, message: input.message, legIds });
      const seqs = legRows.filter((l) => legIds.includes(l.id)).map((l) => l.seq);
      await notify(tx, {
        orgId: org.id,
        userId: t.createdBy,
        kind: 'share_response',
        title: `Someone new offered to help with "${t.title}"`,
        body:
          `${input.name} saw the public page for "${t.title}" and offered to help` +
          `${seqs.length ? ` with leg ${seqs.join(', ')}` : ''}. Open the transport to see their details and decide whether to invite them.`,
        url: `/o/${org.slug}/transports/${t.id}`,
        dedupeMinutes: 10,
      });
    });
    return { ok: true };
  });
}

async function settings(tx: Tx, c: OrgCtx, id: string): Promise<ShareSettings> {
  const [t] = await tx.select().from(transports).where(eq(transports.id, id));
  if (!t) throw notFound('Transport not found.');
  const legRows = await tx.select().from(legs).where(eq(legs.transportId, id)).orderBy(asc(legs.seq));
  const rows = await tx.select().from(shareResponses).where(eq(shareResponses.transportId, id)).orderBy(desc(shareResponses.createdAt));
  return {
    enabled: t.shareEnabled,
    url: t.shareToken ? shareUrl(c.org.slug, t.shareToken) : null,
    state: stateOf(t, legRows),
    origin: t.shareEnabled || t.shareToken ? originOf(t) : null,
    destination: t.shareEnabled || t.shareToken ? destOf(t) : null,
    responses: rows.map(
      (r): ShareResponse => ({
        id: r.id,
        name: r.name,
        email: r.email,
        phone: r.phone,
        message: r.message,
        legSeqs: legRows.filter((l) => r.legIds.includes(l.id)).map((l) => l.seq),
        status: r.status as ShareResponseStatus,
        createdAt: r.createdAt.toISOString(),
      }),
    ),
  };
}

/** Coordinators' side: switching the public page on and off, and deciding about the people who answer. */
export async function shareRoutes(app: FastifyInstance): Promise<void> {
  app.get('/transports/:id/share', async (req): Promise<ShareSettings> => {
    const c = orgCtx(req);
    requireManage(c);
    const { id } = req.params as { id: string };
    return c.db((tx) => settings(tx, c, id));
  });

  app.put('/transports/:id/share', async (req): Promise<ShareSettings> => {
    const c = orgCtx(req);
    requireManage(c);
    const { id } = req.params as { id: string };
    const input = parse(shareSettingsSchema, req.body);
    const before = await c.db(async (tx) => {
      const [t] = await tx.select().from(transports).where(eq(transports.id, id));
      if (!t) throw notFound('Transport not found.');
      if (input.enabled && (t.status === 'completed' || t.status === 'cancelled')) throw badRequest(`This transport is ${t.status}, so there is nothing to ask for help with.`);
      return t;
    });
    // Looking up the towns takes a moment, so it happens outside the database transaction, and only the first time.
    // Nothing is stored when the town cannot be found, so it is looked for again next time.
    const origin = input.origin ?? stored(before.shareOrigin) ?? (input.enabled ? await townOf({ name: before.originName, lat: before.originLat, lng: before.originLng }) : null);
    const destination = input.destination ?? stored(before.shareDest) ?? (input.enabled ? await townOf({ name: before.destName, lat: before.destLat, lng: before.destLng }) : null);
    // And the hand-off towns, so the first visitor does not wait for them.
    if (input.enabled) {
      const legRows = await c.db((tx) => tx.select().from(legs).where(eq(legs.transportId, id)).orderBy(asc(legs.seq)));
      await handoffTowns(c.org.id, before, legRows);
    }
    return c.db(async (tx) => {
      await tx
        .update(transports)
        .set({
          shareEnabled: input.enabled,
          shareToken: before.shareToken ?? (input.enabled ? randomBytes(12).toString('base64url') : null),
          shareOrigin: origin,
          shareDest: destination,
        })
        .where(eq(transports.id, id));
      return settings(tx, c, id);
    });
  });

  /** Approves someone who offered: they are added as a driver, invited by email, and shown this transport's open legs. */
  app.post('/transports/:id/share/responses/:responseId/invite', async (req) => {
    const c = orgCtx(req);
    requireManage(c);
    const { id, responseId } = req.params as { id: string; responseId: string };
    return c.db(async (tx) => {
      const [r] = await tx.select().from(shareResponses).where(and(eq(shareResponses.id, responseId), eq(shareResponses.transportId, id)));
      if (!r) throw notFound('That offer was not found.');
      const { userId, created } = await addMember(tx, c, { name: r.name, email: r.email, role: 'driver' });
      const [profile] = await tx.select({ id: driverProfiles.id }).from(driverProfiles).where(eq(driverProfiles.userId, userId));
      if (!profile) await saveProfile(tx, c, userId, { phone: r.phone } as DriverProfileInput);
      if (created) await sendInvite(tx, c, userId);
      // So the transport they offered for is waiting for them once they have joined.
      await tx.insert(transportRequests).values({ orgId: c.org.id, transportId: id, userId }).onConflictDoNothing();
      await tx.update(transports).set({ status: 'recruiting' }).where(and(eq(transports.id, id), eq(transports.status, 'draft')));
      await tx.update(shareResponses).set({ status: 'invited' }).where(eq(shareResponses.id, responseId));
      return { userId, alreadyOnTeam: !created };
    });
  });

  app.post('/transports/:id/share/responses/:responseId/dismiss', async (req) => {
    const c = orgCtx(req);
    requireManage(c);
    const { id, responseId } = req.params as { id: string; responseId: string };
    const updated = await c.db((tx) =>
      tx
        .update(shareResponses)
        .set({ status: 'dismissed' })
        .where(and(eq(shareResponses.id, responseId), eq(shareResponses.transportId, id)))
        .returning({ id: shareResponses.id }),
    );
    if (updated.length === 0) throw notFound('That offer was not found.');
    return { ok: true };
  });

  /** Removes someone's details altogether, for example when they ask. */
  app.delete('/transports/:id/share/responses/:responseId', async (req) => {
    const c = orgCtx(req);
    requireManage(c);
    const { id, responseId } = req.params as { id: string; responseId: string };
    await c.db((tx) => tx.delete(shareResponses).where(and(eq(shareResponses.id, responseId), eq(shareResponses.transportId, id))));
    return { ok: true };
  });
}
