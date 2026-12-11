import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { drainJobs } from '../src/lib/jobs.js';
import { outbox } from '../src/notify/email.js';
import { townFromName } from '../src/routes/share.js';
import { Agent, NYC, RALEIGH, addDriver, createOrg, getApp, inDays, linkFor, resetDb, signup } from './helpers.js';

const O = '/api/o/happy-tails';
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

afterAll(async () => {
  await (await getApp()).close();
});

describe('the town in a place name', () => {
  it('is found at the end of an address, and not guessed otherwise', () => {
    expect(townFromName('Charlotte, NC')).toBe('Charlotte, NC');
    expect(townFromName('412 Oak St, Charlotte, NC 28202, USA')).toBe('Charlotte, NC');
    expect(townFromName('Near Brunswick County, VA')).toBe('Brunswick County, VA');
    expect(townFromName("Love's Travel Stop, 1 Exit Rd, Greensboro, NC, United States")).toBe('Greensboro, NC');
    expect(townFromName('Humane Society, Charlotte')).toBeNull();
    expect(townFromName('412 Oak St, NC')).toBeNull();
    expect(townFromName('Town 35.78,-78.64')).toBeNull();
  });
});

describe("a transport's public page", () => {
  let cora: Agent;
  let dan: { agent: Agent; userId: string };
  let stranger: Agent;
  let id: string;
  let legs: any[];
  let pub: string; // the public API address
  let biscuitId: string;

  beforeAll(async () => {
    await resetDb();
    cora = await signup('Cora Coordinator', 'cora@happytails.example');
    await createOrg(cora, 'Happy Tails Rescue', 'happy-tails');
    dan = await addDriver(cora, O, 'Dan Driver', 'dan@drivers.example', { phone: '919-555-0111' });
    stranger = new Agent(await getApp());
    id = (
      await cora.ok('POST', `${O}/transports`, {
        title: 'Biscuit goes north',
        origin: { ...RALEIGH, name: '12 Secret Lane, Raleigh, NC' },
        destination: { ...NYC, name: '99 Hidden Street, New York, NY' },
        departAt: inDays(7),
        notes: 'Gate code 4321',
        animals: [{ name: 'Biscuit', breed: 'Beagle mix', size: 'small', notes: 'Nervous with men' }, { name: 'Gravy', size: 'large' }],
      })
    ).id;
    const t = await cora.ok('GET', `${O}/transports/${id}`);
    legs = t.legs;
    biscuitId = t.animals.find((a: any) => a.name === 'Biscuit').id;
    await cora.ok('PUT', `${O}/animals/${biscuitId}/photo`, { data: PNG });
  });

  it('does not exist until a coordinator switches it on, and only they can', async () => {
    expect(await cora.ok('GET', `${O}/transports/${id}/share`)).toMatchObject({ enabled: false, url: null, responses: [] });
    expect((await stranger.req('GET', '/api/public/s/happy-tails/AAAAAAAAAAAAAAAA')).status).toBe(404);
    expect((await dan.agent.req('GET', `${O}/transports/${id}/share`)).status).toBe(403);
    expect((await dan.agent.req('PUT', `${O}/transports/${id}/share`, { enabled: true })).status).toBe(403);

    const s = await cora.ok('PUT', `${O}/transports/${id}/share`, { enabled: true });
    expect(s).toMatchObject({ enabled: true, state: 'open' });
    expect(s.url).toMatch(/\/s\/happy-tails\/[A-Za-z0-9_-]{16}$/);
    // The two ends are named by town, taken from the end of the address typed in, never the address itself.
    expect(s).toMatchObject({ origin: 'Raleigh, NC', destination: 'New York, NY' });
    pub = `/api/public${new URL(s.url).pathname}`;
  });

  it('shows the animals, towns, date and open legs, and nothing private', async () => {
    const res = await stranger.req('GET', pub);
    expect(res.status).toBe(200);
    const v = res.body;
    expect(v).toMatchObject({ orgName: 'Happy Tails Rescue', state: 'open', title: 'Biscuit goes north' });
    expect(v.animals.map((a: any) => a.name)).toEqual(['Biscuit', 'Gravy']);
    expect(Object.keys(v.animals[0]).sort()).toEqual(['breed', 'name', 'photo', 'size', 'species']);
    expect(v.legs).toHaveLength(legs.length);
    expect(v.legs.every((l: any) => l.open)).toBe(true);
    const text = JSON.stringify(v);
    for (const secret of ['Secret Lane', 'Hidden Street', 'Gate code', 'Nervous', 'Cora', '555', 'cora@']) expect(text).not.toContain(secret);
    // Hand-offs are named by town too, not by the meeting place itself.
    for (const l of legs) expect(text).not.toContain(`"${l.end.name}"`);
    expect(v.legs[0].to).toMatch(/^Town /);

    // The picture of an animal on this transport is served; nothing else is.
    const app = await getApp();
    const photo = await app.inject({ method: 'GET', url: v.animals[0].photo });
    expect(photo.statusCode).toBe(200);
    expect(photo.headers['content-type']).toBe('image/png');
    expect(v.animals[1].photo).toBeNull();
    const waiting = await cora.ok('POST', `${O}/animals`, { name: 'Otto' });
    await cora.ok('PUT', `${O}/animals/${waiting.id}/photo`, { data: PNG });
    expect((await stranger.req('GET', `${pub}/animals/${waiting.id}/photo`)).status).toBe(404);

    // Knowing the link gets a stranger no further into the organization.
    expect((await stranger.req('GET', `${O}/transports/${id}`)).status).toBe(401);
    expect((await stranger.req('GET', `${O}/animals/${biscuitId}/photo`)).status).toBe(401);
  });

  it('takes an offer of help, which reaches the coordinator and nobody else', async () => {
    outbox.length = 0;
    const offer = { name: 'Nell Newcomer', email: 'Nell@Example.org', phone: '555-0199', message: 'I have a crate.', legIds: [legs[1].id, '00000000-0000-4000-8000-000000000000'] };
    await stranger.ok('POST', `${pub}/offers`, offer);
    // Sending it twice changes the one offer; a form filled in by a script is quietly dropped.
    await stranger.ok('POST', `${pub}/offers`, { ...offer, message: 'I have two crates.' });
    await stranger.ok('POST', `${pub}/offers`, { name: 'Bot', email: 'bot@spam.example', website: 'http://spam.example' });
    expect((await stranger.req('POST', `${pub}/offers`, { name: 'No Email' })).status).toBe(400);
    await drainJobs();

    const s = await cora.ok('GET', `${O}/transports/${id}/share`);
    expect(s.responses).toHaveLength(1);
    expect(s.responses[0]).toMatchObject({ name: 'Nell Newcomer', email: 'nell@example.org', phone: '555-0199', message: 'I have two crates.', legSeqs: [2], status: 'new' });
    const told = outbox.filter((e) => e.subject.includes('offered to help'));
    expect(told.map((e) => e.to)).toEqual(['cora@happytails.example']);
    // Offering does not make someone a member.
    expect((await cora.ok('GET', `${O}/drivers`)).some((d: any) => d.email === 'nell@example.org')).toBe(false);
  });

  it('lets a coordinator invite the person, or turn them down', async () => {
    outbox.length = 0;
    const [nell] = (await cora.ok('GET', `${O}/transports/${id}/share`)).responses;
    expect((await dan.agent.req('POST', `${O}/transports/${id}/share/responses/${nell.id}/invite`, {})).status).toBe(403);
    const res = await cora.ok('POST', `${O}/transports/${id}/share/responses/${nell.id}/invite`, {});
    expect(res.alreadyOnTeam).toBe(false);
    await drainJobs();
    expect(linkFor('nell@example.org', 'invite')).toBeTruthy();
    const roster = await cora.ok('GET', `${O}/drivers`);
    expect(roster.find((d: any) => d.email === 'nell@example.org')).toMatchObject({ name: 'Nell Newcomer', memberStatus: 'invited', phone: '555-0199' });
    // The transport is now asking for drivers, and she is one of the people asked.
    expect(await cora.ok('GET', `${O}/transports/${id}`)).toMatchObject({ status: 'recruiting', requestedCount: 1 });
    expect((await cora.ok('GET', `${O}/transports/${id}/share`)).responses[0].status).toBe('invited');

    await stranger.ok('POST', `${pub}/offers`, { name: 'Odd Offer', email: 'odd@example.org' });
    await stranger.ok('POST', `${pub}/offers`, { name: 'Gone Soon', email: 'gone@example.org' });
    let rs = (await cora.ok('GET', `${O}/transports/${id}/share`)).responses;
    const odd = rs.find((r: any) => r.name === 'Odd Offer');
    const gone = rs.find((r: any) => r.name === 'Gone Soon');
    expect(odd.legSeqs).toEqual([]);
    await cora.ok('POST', `${O}/transports/${id}/share/responses/${odd.id}/dismiss`, {});
    await cora.ok('DELETE', `${O}/transports/${id}/share/responses/${gone.id}`);
    rs = (await cora.ok('GET', `${O}/transports/${id}/share`)).responses;
    expect(rs.map((r: any) => [r.name, r.status]).sort()).toEqual([['Nell Newcomer', 'invited'], ['Odd Offer', 'dismissed']]);
  });

  it('can be switched off and on again, keeping the same address', async () => {
    const before = await cora.ok('GET', `${O}/transports/${id}/share`);
    expect(await cora.ok('PUT', `${O}/transports/${id}/share`, { enabled: false })).toMatchObject({ enabled: false, url: before.url });
    expect((await stranger.req('GET', pub)).status).toBe(404);
    expect((await stranger.req('GET', `${pub}/animals/${biscuitId}/photo`)).status).toBe(404);
    expect((await stranger.req('POST', `${pub}/offers`, { name: 'Late', email: 'late@example.org' })).status).toBe(404);

    const again = await cora.ok('PUT', `${O}/transports/${id}/share`, { enabled: true, origin: 'Raleigh area', destination: 'New York City' });
    expect(again).toMatchObject({ enabled: true, url: before.url, origin: 'Raleigh area', destination: 'New York City' });
    const v = await stranger.ok('GET', pub);
    expect(v.legs[0].from).toBe('Raleigh area');
    expect(v.legs.at(-1).to).toBe('New York City');
  });

  it('says the legs are covered once they are, and closes when the transport ends', async () => {
    for (const l of legs) await cora.ok('POST', `${O}/transports/${id}/legs/${l.id}/assign`, { userId: dan.userId });
    let v = await stranger.ok('GET', pub);
    expect(v.state).toBe('filled');
    expect(v.legs.some((l: any) => l.open)).toBe(false);
    expect((await stranger.req('POST', `${pub}/offers`, { name: 'Late', email: 'late@example.org' })).status).toBe(400);

    await cora.ok('POST', `${O}/transports/${id}/cancel`, {});
    v = await stranger.ok('GET', pub);
    expect(v).toMatchObject({ state: 'closed', animals: [], legs: [] });
    expect((await stranger.req('GET', `${pub}/animals/${biscuitId}/photo`)).status).toBe(404);
    await cora.ok('PUT', `${O}/transports/${id}/share`, { enabled: false });
    expect((await cora.req('PUT', `${O}/transports/${id}/share`, { enabled: true })).status).toBe(400);
  });
});
