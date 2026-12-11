import {
  createDriverSchema,
  driverProfileSchema,
  importDriversSchema,
  inviteDriversSchema,
  parseInviteList,
  parseCsv,
  type Driver,
  type DriverHistory,
  type DriverProfileInput,
  type Vehicle,
  type VehicleInput,
} from '@petxport/shared';
import { and, asc, desc, eq, inArray, ne, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { shownName, withOrg, type Tx } from '../db/client.js';
import { env } from '../env.js';
import { driverProfiles, legs, memberships, transports, users, vehicles } from '../db/schema.js';
import { badRequest, notFound, orgCtx, parse, photoPath, requireManage, type OrgCtx } from '../lib/http.js';
import { enqueue, registerJob } from '../lib/jobs.js';
import { getProvider } from '../routing/index.js';
import { addMember, sendInvite } from './orgs.js';

const vehicleColumns = { id: vehicles.id, make: vehicles.make, model: vehicles.model, color: vehicles.color, plate: vehicles.plate };

/** Each person's cars in this organization, oldest first: the first is the one assumed unless they say otherwise. */
export async function vehiclesOf(tx: Tx, userIds: string[]): Promise<Map<string, Vehicle[]>> {
  const byUser = new Map<string, Vehicle[]>();
  if (userIds.length === 0) return byUser;
  const rows = await tx
    .select({ userId: vehicles.userId, ...vehicleColumns })
    .from(vehicles)
    .where(inArray(vehicles.userId, userIds))
    .orderBy(asc(vehicles.createdAt), asc(vehicles.id));
  for (const { userId, ...v } of rows) byUser.set(userId, [...(byUser.get(userId) ?? []), v]);
  return byUser;
}

/** Makes the person's list of cars match what was sent: changed, added, and removed. */
async function saveVehicles(tx: Tx, c: OrgCtx, userId: string, list: VehicleInput[]): Promise<void> {
  const mine = await tx.select(vehicleColumns).from(vehicles).where(eq(vehicles.userId, userId));
  const kept = new Set<string>();
  const same = (a: Omit<VehicleInput, 'id'>, b: Vehicle) => a.make === b.make && a.model === b.model && a.color === b.color && (a.plate ?? null) === b.plate;
  // Oldest first is the order they are shown in, so new ones are stamped a moment apart.
  let n = 0;
  for (const { id: sentId, ...car } of list) {
    // A car sent without its id (the form was saved twice) is the same car, so a driver's choice of it for a transport survives.
    const id = mine.find((v) => v.id === sentId && !kept.has(v.id))?.id ?? mine.find((v) => !kept.has(v.id) && same(car, v))?.id;
    if (id) {
      kept.add(id);
      await tx.update(vehicles).set(car).where(eq(vehicles.id, id));
    } else {
      await tx.insert(vehicles).values({ ...car, orgId: c.org.id, userId, createdAt: new Date(Date.now() + n++) });
    }
  }
  const gone = mine.filter((v) => !kept.has(v.id)).map((v) => v.id);
  if (gone.length > 0) await tx.delete(vehicles).where(inArray(vehicles.id, gone));
}

/** Swaps the stored date for the picture's address. Like the name, it is not shown until the invitation is accepted. */
function withPhoto<T extends { userId: string; photoAt: Date | null; memberStatus: string }>(c: OrgCtx, row: T): Omit<T, 'photoAt'> & { photo: string | null } {
  const { photoAt, ...rest } = row;
  return { ...rest, photo: row.memberStatus === 'invited' ? null : photoPath(c.org.slug, row.userId, photoAt) };
}

function driverSelect(tx: Tx, c: OrgCtx) {
  return tx
    .select({
      userId: users.id,
      name: shownName,
      photoAt: users.photoUpdatedAt,
      email: users.email,
      memberStatus: memberships.status,
      role: memberships.role,
      phone: driverProfiles.phone,
      homeAddress: driverProfiles.homeAddress,
      homeLat: driverProfiles.homeLat,
      homeLng: driverProfiles.homeLng,
      homeStreet: driverProfiles.homeStreet,
      homeCity: driverProfiles.homeCity,
      homeState: driverProfiles.homeState,
      homePostalCode: driverProfiles.homePostalCode,
      homeCountry: driverProfiles.homeCountry,
      maxMiles: driverProfiles.maxMiles,
      availability: driverProfiles.availability,
      vehicle: driverProfiles.vehicle,
      crateCapacity: driverProfiles.crateCapacity,
      maxAnimalSize: driverProfiles.maxAnimalSize,
      notes: driverProfiles.notes,
      notifyEmail: driverProfiles.notifyEmail,
      notifySms: driverProfiles.notifySms,
      notifyPush: driverProfiles.notifyPush,
      active: driverProfiles.active,
      // Finished legs only, and only this organization's: row-level security keeps the count inside it.
      legsDriven: sql<number>`(select count(*)::int from legs l where l.driver_id = ${users.id} and l.status = 'done')`,
      lastDroveAt: sql<string | null>`(select to_char(max(l.arrive_at) at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') from legs l where l.driver_id = ${users.id} and l.status = 'done')`,
    })
    .from(driverProfiles)
    .innerJoin(users, eq(users.id, driverProfiles.userId))
    .innerJoin(memberships, and(eq(memberships.userId, driverProfiles.userId), eq(memberships.orgId, driverProfiles.orgId)))
    .$dynamic();
}

/** Creates or updates a profile. An address without coordinates is geocoded in the background. */
export async function saveProfile(tx: Tx, c: OrgCtx, userId: string, input: DriverProfileInput, self = false): Promise<void> {
  const [existing] = await tx.select().from(driverProfiles).where(eq(driverProfiles.userId, userId));
  const values: Partial<typeof driverProfiles.$inferInsert> = {};
  for (const [key, value] of Object.entries(input)) {
    if (value !== undefined && key !== 'vehicles') (values as Record<string, unknown>)[key] = value;
  }
  if (input.vehicles) await saveVehicles(tx, c, userId, input.vehicles);
  if (!self) {
    // Text messages cost money and need consent: only the person themself can switch them on,
    // and changing someone's number for them switches texts off until they confirm.
    if (!existing?.notifySms || ('phone' in values && values.phone !== existing.phone)) values.notifySms = false;
    else delete values.notifySms;
  } else if (!c.canManage) {
    // "Notes" is the coordinators' own record about a driver; the driver does not edit it.
    delete values.notes;
  }
  const addressChanged = 'homeAddress' in values && values.homeAddress !== existing?.homeAddress;
  const hasCoords = values.homeLat != null && values.homeLng != null;
  if (addressChanged && !hasCoords) {
    // Typed by hand or imported, not picked from the search: the old location and pieces no longer apply.
    values.homeLat = null;
    values.homeLng = null;
    Object.assign(values, { homeStreet: null, homeCity: null, homeState: null, homePostalCode: null, homeCountry: null });
  }
  if (self && values.notifySms && !existing?.notifySms) {
    // Ticking the box on your own profile is the agreement to be texted; keep the date as the record.
    await tx.update(users).set({ smsConsentAt: new Date() }).where(eq(users.id, userId));
  }
  let profileId = existing?.id;
  if (existing) {
    if (Object.keys(values).length > 0) await tx.update(driverProfiles).set(values).where(eq(driverProfiles.id, existing.id));
  } else {
    const [row] = await tx
      .insert(driverProfiles)
      .values({ ...values, orgId: c.org.id, userId })
      .returning({ id: driverProfiles.id });
    profileId = row!.id;
  }
  if (addressChanged && !hasCoords && values.homeAddress) {
    await enqueue(tx, 'geocode_driver', { orgId: c.org.id, profileId, address: values.homeAddress });
  }
}

registerJob('geocode_driver', async (payload) => {
  const { orgId, profileId, address, tidy } = payload as { orgId: string; profileId: string; address: string; tidy?: boolean };
  const [place] = await getProvider().geocode(address);
  if (!place) return;
  await withOrg(orgId, null, (tx) =>
    tx
      .update(driverProfiles)
      .set({
        homeLat: place.lat,
        homeLng: place.lng,
        homeStreet: place.parts?.street ?? null,
        homeCity: place.parts?.city ?? null,
        homeState: place.parts?.state ?? null,
        homePostalCode: place.parts?.postalCode ?? null,
        homeCountry: place.parts?.country ?? null,
        // What someone typed is normally left as they wrote it; `tidy` (see tidy-addresses.ts)
        // also replaces the stored line with the short form.
        ...(tidy ? { homeAddress: place.name } : {}),
      })
      // Only if the address has not been changed again since.
      .where(and(eq(driverProfiles.id, profileId), eq(driverProfiles.homeAddress, address))),
  );
});

const CSV_COLUMNS: Record<string, keyof DriverProfileInput | 'name' | 'email'> = {
  name: 'name',
  email: 'email',
  phone: 'phone',
  address: 'homeAddress',
  'home address': 'homeAddress',
  vehicle: 'vehicle',
  availability: 'availability',
  'max miles': 'maxMiles',
  'crate capacity': 'crateCapacity',
  notes: 'notes',
};

export async function driverRoutes(app: FastifyInstance): Promise<void> {
  app.get('/drivers', async (req): Promise<Driver[]> => {
    const c = orgCtx(req);
    requireManage(c);
    return c.db(async (tx) => {
      const rows = await driverSelect(tx, c).orderBy(users.name);
      const cars = await vehiclesOf(tx, rows.map((d) => d.userId));
      return rows.map((d) => ({ ...withPhoto(c, d), vehicles: cars.get(d.userId) ?? [] }));
    });
  });

  app.post('/drivers', { config: { rateLimit: { max: env.isTest ? 100_000 : 30, timeWindow: '1 minute' } } }, async (req) => {
    const c = orgCtx(req);
    requireManage(c);
    const { name, email, sendInvite: invite, ...profile } = parse(createDriverSchema, req.body);
    return c.db(async (tx) => {
      const { userId, created } = await addMember(tx, c, { name, email, role: 'driver' });
      const [existing] = await tx.select({ id: driverProfiles.id }).from(driverProfiles).where(eq(driverProfiles.userId, userId));
      if (existing) throw badRequest('That person is already on the driver list.');
      await saveProfile(tx, c, userId, profile);
      if (created && invite) await sendInvite(tx, c, userId);
      return { userId };
    });
  });

  app.post('/drivers/import', { config: { rateLimit: { max: env.isTest ? 100_000 : 5, timeWindow: '1 minute' } } }, async (req) => {
    const c = orgCtx(req);
    requireManage(c);
    const input = parse(importDriversSchema, req.body);
    const rows = parseCsv(input.csv);
    const header = rows.shift()?.map((h) => h.trim().toLowerCase()) ?? [];
    if (!header.includes('name') || !header.includes('email')) {
      throw badRequest('The first row must be column names and include at least "name" and "email".');
    }
    if (rows.length > 2000) throw badRequest('Import at most 2,000 drivers at a time.');
    const skipped: { row: number; reason: string }[] = [];
    let added = 0;
    await c.db(async (tx) => {
      for (const [i, row] of rows.entries()) {
        const record: Record<string, unknown> = {};
        header.forEach((h, col) => {
          const key = CSV_COLUMNS[h];
          const value = row[col]?.trim();
          if (!key || !value) return;
          record[key] = key === 'maxMiles' || key === 'crateCapacity' ? Number(value) : value;
        });
        const parsed = createDriverSchema.safeParse({ ...record, sendInvite: input.sendInvites });
        if (!parsed.success) {
          const issue = parsed.error.issues[0];
          skipped.push({ row: i + 2, reason: `${issue?.path.join('.') || 'row'}: ${issue?.message ?? 'invalid'}` });
          continue;
        }
        const { name, email, sendInvite: invite, ...profile } = parsed.data;
        const { userId, created } = await addMember(tx, c, { name, email, role: 'driver' });
        const [existing] = await tx.select({ id: driverProfiles.id }).from(driverProfiles).where(eq(driverProfiles.userId, userId));
        if (existing) {
          skipped.push({ row: i + 2, reason: `${email} is already on the driver list` });
          continue;
        }
        await saveProfile(tx, c, userId, profile);
        if (created && invite) await sendInvite(tx, c, userId);
        added++;
      }
    });
    return { added, skipped };
  });

  /**
   * The quick way to grow the roster: paste email addresses, and each person
   * gets a link to set a password and fill in their own driver details.
   */
  app.post('/drivers/invite', { config: { rateLimit: { max: env.isTest ? 100_000 : 5, timeWindow: '1 minute' } } }, async (req) => {
    const c = orgCtx(req);
    requireManage(c);
    const { people, invalid } = parseInviteList(parse(inviteDriversSchema, req.body).emails);
    if (people.length > 500) throw badRequest('Invite at most 500 people at a time.');
    const skipped: { email: string; reason: string }[] = invalid.map((entry) => ({ email: entry, reason: 'not an email address' }));
    let invited = 0;
    await c.db(async (tx) => {
      for (const person of people) {
        const { userId } = await addMember(tx, c, { ...person, role: 'driver' });
        const [member] = await tx
          .select({ status: memberships.status })
          .from(memberships)
          .where(and(eq(memberships.orgId, c.org.id), eq(memberships.userId, userId)));
        if (member?.status === 'disabled') {
          skipped.push({ email: person.email, reason: 'was removed from this organization; restore them in Settings first' });
          continue;
        }
        const [profile] = await tx.select({ id: driverProfiles.id }).from(driverProfiles).where(eq(driverProfiles.userId, userId));
        if (!profile) await saveProfile(tx, c, userId, {} as DriverProfileInput);
        if (member?.status === 'active') {
          skipped.push({ email: person.email, reason: profile ? 'already on the team' : 'already on the team; added to the driver list' });
          continue;
        }
        // Still "invited": a fresh link is sent, which also covers reminding someone.
        await sendInvite(tx, c, userId);
        invited++;
      }
    });
    return { invited, skipped };
  });

  app.get('/drivers/:userId', async (req): Promise<Driver> => {
    const c = orgCtx(req);
    const { userId } = parse(z.object({ userId: z.string().uuid() }), req.params);
    if (userId !== c.user.id) requireManage(c);
    const [found] = await c.db((tx) => driverSelect(tx, c).where(eq(driverProfiles.userId, userId)));
    if (!found) throw notFound('No driver profile yet.');
    const cars = await c.db((tx) => vehiclesOf(tx, [userId]));
    const row = { ...withPhoto(c, found), vehicles: cars.get(userId) ?? [] };
    // Coordinators' notes about a driver are not shown to that driver.
    return c.canManage ? row : { ...row, notes: null };
  });

  /** What someone has driven for this organization. Their own to see, and coordinators'. */
  app.get('/drivers/:userId/history', async (req): Promise<DriverHistory> => {
    const c = orgCtx(req);
    const { userId } = parse(z.object({ userId: z.string().uuid() }), req.params);
    if (userId !== c.user.id) requireManage(c);
    return c.db(async (tx) => {
      const [totals] = await tx
        .select({
          legsDriven: sql<number>`count(*)::int`,
          metersDriven: sql<number>`coalesce(sum(${legs.distanceM}), 0)::int`,
          transportsDriven: sql<number>`count(distinct ${legs.transportId})::int`,
          lastDroveAt: sql<Date | null>`max(${legs.arriveAt})`,
        })
        .from(legs)
        .where(and(eq(legs.driverId, userId), eq(legs.status, 'done')));
      const rows = await tx
        .select({
          legId: legs.id,
          transportId: legs.transportId,
          transportTitle: transports.title,
          seq: legs.seq,
          legCount: sql<number>`(select count(*)::int from legs l where l.transport_id = ${transports.id})`,
          startName: legs.startName,
          endName: legs.endName,
          departAt: legs.departAt,
          distanceM: legs.distanceM,
          status: legs.status,
        })
        .from(legs)
        .innerJoin(transports, eq(transports.id, legs.transportId))
        .where(and(eq(legs.driverId, userId), ne(transports.status, 'cancelled')))
        .orderBy(desc(legs.departAt))
        .limit(100);
      const last = totals?.lastDroveAt;
      return {
        legsDriven: totals?.legsDriven ?? 0,
        metersDriven: totals?.metersDriven ?? 0,
        transportsDriven: totals?.transportsDriven ?? 0,
        lastDroveAt: last ? new Date(last).toISOString() : null,
        legs: rows.map((r) => ({ ...r, departAt: r.departAt.toISOString() })),
      };
    });
  });

  app.put('/drivers/:userId', async (req) => {
    const c = orgCtx(req);
    const { userId } = parse(z.object({ userId: z.string().uuid() }), req.params);
    const isSelf = userId === c.user.id;
    if (!isSelf) requireManage(c);
    const body = (req.body ?? {}) as Record<string, unknown>;
    const input = parse(driverProfileSchema, body);
    return c.db(async (tx) => {
      const [member] = await tx
        .select({ id: memberships.id, status: memberships.status })
        .from(memberships)
        .where(and(eq(memberships.orgId, c.org.id), eq(memberships.userId, userId)));
      if (!member) throw notFound();
      await saveProfile(tx, c, userId, input, isSelf);
      const newName = typeof body.name === 'string' ? body.name.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, 120) : '';
      if (newName && c.canManage && !isSelf && member.status === 'invited') {
        // Coordinators may correct the name they entered for someone who has not joined yet.
        // This only changes how this organization sees them, never the person's own account.
        await tx.update(memberships).set({ displayName: newName }).where(eq(memberships.id, member.id));
      }
      return { ok: true };
    });
  });
}
