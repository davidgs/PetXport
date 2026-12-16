import pg from 'pg';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { env } from '../src/env.js';
import { drainJobs } from '../src/lib/jobs.js';
import { outbox } from '../src/notify/email.js';
import { Agent, NYC, RALEIGH, addDriver, createOrg, getApp, inDays, resetDb, signup } from './helpers.js';

const A = '/api/o/happy-tails';
const B = '/api/o/second-chance';
const DAN = 'dan@drivers.example';

afterAll(async () => {
  env.platformAdminEmails = [];
  await (await getApp()).close();
});

/** Every place in the database, as its owner sees it, where this text still appears. */
async function tracesOf(text: string): Promise<string[]> {
  const client = new pg.Client({ connectionString: env.migrationDatabaseUrl });
  await client.connect();
  const tables = await client.query(`select table_name as t from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE'`);
  const found: string[] = [];
  for (const { t } of tables.rows) {
    const { rows } = await client.query(`select count(*)::int as n from "${t}" x where to_jsonb(x)::text ilike $1`, [`%${text}%`]);
    if (rows[0].n > 0) found.push(t);
  }
  await client.end();
  return found;
}

describe('deleting a person’s data on request', () => {
  let cora: Agent; // admin of Happy Tails
  let olga: Agent; // admin of Second Chance
  let root: Agent; // platform admin, in neither
  let dan: { agent: Agent; userId: string };
  let stranger: Agent;
  let transportId: string;

  const orgId = async (admin: Agent, base: string) => (await admin.ok('GET', base)).id as string;
  const ask = async (email: string) => {
    await stranger.ok('POST', '/api/data-requests', { email });
    await drainJobs();
  };
  const askAndConfirm = async (email: string) => {
    await ask(email);
    const token = [...outbox].reverse().find((m) => m.to === email && m.text.includes('/delete-my-data/'))!.text.match(/\/delete-my-data\/([\w-]+)/)![1];
    await stranger.ok('POST', '/api/data-requests/confirm', { token });
    await drainJobs();
    return token;
  };
  const offerHelp = async (email: string, name: string) => {
    const { url } = await cora.ok('PUT', `${A}/transports/${transportId}/share`, { enabled: true });
    await stranger.ok('POST', `/api/public${new URL(url).pathname}/offers`, { name, email, message: 'Happy to help' });
    await drainJobs();
  };

  beforeEach(async () => {
    await resetDb();
    env.platformAdminEmails = ['root@site.example'];
    stranger = new Agent(await getApp());
    cora = await signup('Cora Coordinator', 'cora@happytails.example');
    await createOrg(cora, 'Happy Tails', 'happy-tails');
    olga = await signup('Olga Organizer', 'olga@second.example');
    await createOrg(olga, 'Second Chance', 'second-chance');
    root = await signup('Root Operator', 'root@site.example');
    dan = await addDriver(cora, A, 'Dan Driverson', DAN, { phone: '919-555-0111' });
    const t = await cora.ok('POST', `${A}/transports`, { title: 'Biscuit north', origin: RALEIGH, destination: NYC, departAt: inDays(7) });
    transportId = t.id;
    const { legs } = await cora.ok('GET', `${A}/transports/${t.id}`);
    await cora.ok('POST', `${A}/transports/${t.id}/legs/${legs[0].id}/assign`, { userId: dan.userId });
    await dan.agent.ok('POST', `${A}/transports/${t.id}/legs/${legs[1].id}/offers`, {});
    await dan.agent.ok('POST', `${A}/transports/${t.id}/messages`, { body: 'See you there' });
    await drainJobs();
  });

  const joinSecond = async () => {
    await olga.ok('POST', `${B}/drivers`, { name: 'Dan D', email: DAN });
    await dan.agent.ok('POST', `/api/orgs/${await orgId(olga, B)}/accept`, {});
    await drainJobs();
  };

  it('answers the same whoever is asked about, and writes only to people it knows', async () => {
    const before = outbox.length;
    expect(await stranger.ok('POST', '/api/data-requests', { email: 'nobody@nowhere.example' })).toEqual({ ok: true });
    await drainJobs();
    expect(outbox).toHaveLength(before);
    await ask(DAN);
    await ask(DAN); // asked again at once: still one email
    expect(outbox.filter((m) => m.to === DAN && m.text.includes('/delete-my-data/'))).toHaveLength(1);
  });

  it('shows admins a request only once it is confirmed, and a link works once', async () => {
    await ask(DAN);
    expect(await cora.ok('GET', `${A}/deletion-requests`)).toEqual([]);
    expect(await root.ok('GET', '/api/admin/deletion-requests')).toEqual([]);
    expect((await stranger.req('POST', '/api/data-requests/confirm', { token: 'not-a-real-token' })).status).toBe(400);
    const { body } = await stranger.req('POST', '/api/data-requests/confirm', { token: linkForDeletion(DAN) });
    expect(body).toEqual({ ok: true });
    expect((await stranger.req('POST', '/api/data-requests/confirm', { token: linkForDeletion(DAN) })).status).toBe(400);
    await drainJobs();

    expect(await cora.ok('GET', `${A}/deletion-requests`)).toMatchObject([{ email: DAN, name: 'Dan Driverson' }]);
    expect(await root.ok('GET', '/api/admin/deletion-requests')).toMatchObject([{ email: DAN, name: 'Dan Driverson' }]);
    // A rescue that does not know them hears nothing, and nor does a driver.
    expect(await olga.ok('GET', `${B}/deletion-requests`)).toEqual([]);
    expect((await dan.agent.req('GET', `${A}/deletion-requests`)).status).toBe(403);
    for (const admin of ['cora@happytails.example', 'root@site.example']) expect(outbox.some((m) => m.to === admin && /delet/i.test(m.subject))).toBe(true);
    expect(outbox.some((m) => m.to === 'olga@second.example' && /delet/i.test(m.subject))).toBe(false);
  });

  it('carried out by the only rescue they are in, leaves no trace of them anywhere', async () => {
    await askAndConfirm(DAN);
    const [{ id }] = await cora.ok('GET', `${A}/deletion-requests`);
    expect((await olga.req('POST', `${B}/deletion-requests/${id}/erase`, { email: DAN })).status).toBe(404);
    expect((await cora.req('POST', `${A}/deletion-requests/${id}/erase`, { email: 'other@drivers.example' })).status).toBe(400);
    await cora.ok('POST', `${A}/deletion-requests/${id}/erase`, { email: DAN });
    expect(outbox.some((m) => m.to === DAN) && (await drainJobs(), outbox.some((m) => m.to === DAN && m.subject.includes('has been deleted')))).toBe(true);

    for (const trace of [DAN, 'Dan Driverson', dan.userId, 'See you there']) expect(await tracesOf(trace), trace).toEqual([]);
    expect((await dan.agent.req('GET', '/api/me')).status).toBe(401);
    const t = await cora.ok('GET', `${A}/transports/${transportId}`);
    expect(t.title).toBe('Biscuit north');
    expect(t.legs[0]).toMatchObject({ status: 'open' });
  });

  it('carried out by one of two rescues, leaves the other and the account until that one has done its part', async () => {
    await joinSecond();
    await askAndConfirm(DAN);
    const [{ id }] = await cora.ok('GET', `${A}/deletion-requests`);
    await cora.ok('POST', `${A}/deletion-requests/${id}/erase`, { email: DAN });
    expect((await dan.agent.ok('GET', '/api/me')).orgs.map((o: any) => o.slug)).toEqual(['second-chance']);
    expect(await cora.ok('GET', `${A}/deletion-requests`)).toEqual([]);
    await olga.ok('POST', `${B}/deletion-requests/${id}/erase`, { email: DAN });
    await drainJobs();
    expect(await tracesOf(DAN)).toEqual([]);
  });

  it('a rescue admin can delete a member’s data unasked, but not the account behind it', async () => {
    expect((await dan.agent.req('POST', `${A}/members/${dan.userId}/erase`, { email: DAN })).status).toBe(403);
    expect((await cora.req('POST', `${A}/members/${dan.userId}/erase`, {})).status).toBe(400);
    expect((await olga.req('POST', `${B}/members/${dan.userId}/erase`, { email: DAN })).status).toBe(404);
    await cora.ok('POST', `${A}/members/${dan.userId}/erase`, { email: DAN });
    expect((await cora.ok('GET', `${A}/members`)).map((m: any) => m.email)).toEqual(['cora@happytails.example']);
    expect((await dan.agent.ok('GET', '/api/me')).orgs).toEqual([]);

    // Putting someone's address on the list and deleting them must not cost them their account.
    const { userId } = await cora.ok('POST', `${A}/members`, { name: 'Who Ever', email: 'olga@second.example', role: 'driver' });
    await cora.ok('POST', `${A}/members/${userId}/erase`, { email: 'olga@second.example' });
    expect((await olga.ok('GET', '/api/me')).orgs).toHaveLength(1);
  });

  it('someone only ever on a rescue’s list goes altogether, without an email', async () => {
    const { userId } = await cora.ok('POST', `${A}/drivers`, { name: 'Lisa Listed', email: 'lisa@drivers.example' });
    await drainJobs();
    const before = outbox.length;
    await cora.ok('POST', `${A}/members/${userId}/erase`, { email: 'lisa@drivers.example' });
    await drainJobs();
    expect(await tracesOf('lisa@drivers.example')).toEqual([]);
    expect(outbox).toHaveLength(before);
  });

  it('nobody can delete themselves this way, or leave a rescue without an admin', async () => {
    const me = await cora.ok('GET', '/api/me');
    expect((await cora.req('POST', `${A}/members/${me.user.id}/erase`, { email: me.user.email })).status).toBe(400);
    const res = await root.req('POST', `/api/admin/orgs/${await orgId(cora, A)}/members/${me.user.id}/erase`, { email: me.user.email });
    expect(res.status).toBe(409);
    expect(res.body.error).toContain('only admin of Happy Tails');
    expect((await root.req('POST', `/api/admin/people/${me.user.id}/erase`, { email: me.user.email })).status).toBe(409);
    expect((await cora.ok('GET', `${A}/drivers`)).length).toBe(1);
  });

  it('waits while the person is driving animals', async () => {
    const { legs } = await cora.ok('GET', `${A}/transports/${transportId}`);
    const client = new pg.Client({ connectionString: env.migrationDatabaseUrl });
    await client.connect();
    await client.query(`update legs set status = 'in_progress' where id = $1`, [legs[0].id]);
    await client.end();
    for (const res of [await cora.req('POST', `${A}/members/${dan.userId}/erase`, { email: DAN }), await root.req('POST', `/api/admin/people/${dan.userId}/erase`, { email: DAN })]) {
      expect(res.status).toBe(409);
      expect(res.body.error).toContain('driving a leg right now');
    }
    expect((await dan.agent.ok('GET', '/api/me')).orgs).toHaveLength(1);
  });

  it('a platform admin can delete someone from one rescue and leave the others alone', async () => {
    await joinSecond();
    const [found] = await root.ok('GET', `/api/admin/people?q=driverson`);
    expect(found).toMatchObject({ email: DAN, rescues: [{ name: 'Happy Tails', role: 'driver', alone: false }, { name: 'Second Chance', alone: false }] });
    const path = `/api/admin/orgs/${await orgId(cora, A)}/members/${dan.userId}/erase`;
    expect((await cora.req('POST', path, { email: DAN })).status).toBe(404);
    expect((await root.req('POST', path, { email: 'wrong@drivers.example' })).status).toBe(400);
    await root.ok('POST', path, { email: DAN });
    expect((await cora.ok('GET', `${A}/drivers`))).toEqual([]);
    expect((await olga.ok('GET', `${B}/drivers`)).map((d: any) => d.email)).toEqual([DAN]);
    expect((await dan.agent.ok('GET', '/api/me')).orgs.map((o: any) => o.slug)).toEqual(['second-chance']);
    // Everything else inside a rescue is still closed to them.
    expect((await root.req('PATCH', A, { name: 'Mine now' })).status).toBe(403);
  });

  it('a platform admin can delete someone from every rescue at once, and nobody else can', async () => {
    await joinSecond();
    await offerHelp(DAN, 'Dan Driverson');
    expect((await cora.req('GET', '/api/admin/people?q=dan')).status).toBe(404);
    expect((await cora.req('POST', `/api/admin/people/${dan.userId}/erase`, { email: DAN })).status).toBe(404);
    await root.ok('POST', `/api/admin/people/${dan.userId}/erase`, { email: DAN });
    await drainJobs();
    for (const trace of [DAN, 'Dan Driverson', dan.userId]) expect(await tracesOf(trace), trace).toEqual([]);
    const self = await root.ok('GET', '/api/me');
    expect((await root.req('POST', `/api/admin/people/${self.user.id}/erase`, { email: self.user.email })).status).toBe(400);
  });

  it('covers someone with no account who once offered help', async () => {
    const VAL = 'val@elsewhere.example';
    await offerHelp(VAL, 'Val Visitor');
    await askAndConfirm(VAL);
    expect(await root.ok('GET', '/api/admin/deletion-requests')).toMatchObject([{ email: VAL, name: null }]);
    const [{ id }] = await cora.ok('GET', `${A}/deletion-requests`);
    await cora.ok('POST', `${A}/deletion-requests/${id}/erase`, { email: VAL });
    await drainJobs();
    for (const trace of [VAL, 'Val Visitor']) expect(await tracesOf(trace), trace).toEqual([]);
    expect(await root.ok('GET', '/api/admin/deletion-requests')).toEqual([]);
  });

  it('a request can be set aside without deleting anything', async () => {
    await askAndConfirm(DAN);
    const [{ id }] = await root.ok('GET', '/api/admin/deletion-requests');
    await root.ok('DELETE', `/api/admin/deletion-requests/${id}`);
    expect(await root.ok('GET', '/api/admin/deletion-requests')).toEqual([]);
    expect((await dan.agent.ok('GET', '/api/me')).orgs).toHaveLength(1);
  });
});

function linkForDeletion(email: string): string {
  return [...outbox].reverse().find((m) => m.to === email && m.text.includes('/delete-my-data/'))!.text.match(/\/delete-my-data\/([\w-]+)/)![1]!;
}
