import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { drainJobs } from '../src/lib/jobs.js';
import { outbox } from '../src/notify/email.js';
import { Agent, addDriver, createOrg, getApp, linkFor, resetDb, signup } from './helpers.js';

const O = '/api/o/happy-tails';
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
const PASSWORD = 'correct horse battery';
const mailsTo = (email: string, text: string) => outbox.filter((m) => m.to === email && (m.subject + m.text).includes(text));

afterAll(async () => {
  await (await getApp()).close();
});

describe('asking to join a rescue', () => {
  let cora: Agent;
  let dan: { agent: Agent; userId: string };
  let vera: Agent;
  let stranger: Agent;
  const search = async (q: string) => (await stranger.ok('GET', `/api/public/rescues?q=${encodeURIComponent(q)}`)).map((r: any) => r.slug);
  const mode = (joinRequests: string) => cora.ok('PATCH', O, { joinRequests });

  beforeAll(async () => {
    await resetDb();
    cora = await signup('Cora Coordinator', 'cora@happytails.example');
    await createOrg(cora, 'Happy Tails Rescue', 'happy-tails');
    dan = await addDriver(cora, O, 'Dan Driver', 'dan@drivers.example');
    vera = await signup('Vera Volunteer', 'vera@volunteers.example');
    stranger = new Agent(await getApp());
  });

  it('is off until an admin allows it, and the rescue cannot be found', async () => {
    expect(await cora.ok('GET', O)).toMatchObject({ joinRequests: 'off', joinUrl: expect.stringMatching(/\/join\/happy-tails$/) });
    expect(await search('happy')).toEqual([]);
    expect((await stranger.req('GET', '/api/public/rescues/happy-tails')).status).toBe(404);
    expect((await vera.req('POST', '/api/join-requests', { slug: 'happy-tails' })).status).toBe(404);
    expect((await dan.agent.req('PATCH', O, { joinRequests: 'listed' })).status).toBe(403);
    expect((await cora.req('PATCH', O, { joinRequests: 'everyone' })).status).toBe(400);
  });

  it('with the link only, is reachable by its address but still not found by searching', async () => {
    await mode('link');
    expect(await search('happy')).toEqual([]);
    expect(await stranger.ok('GET', '/api/public/rescues/happy-tails')).toEqual({ slug: 'happy-tails', name: 'Happy Tails Rescue', logo: null });
  });

  it('when listed, is found by part of its name, showing only its name and logo', async () => {
    await mode('listed');
    await cora.ok('PUT', `${O}/logo`, { data: PNG });
    const [found] = await stranger.ok('GET', '/api/public/rescues?q=TAILS');
    expect(Object.keys(found).sort()).toEqual(['logo', 'name', 'slug']);
    expect((await (await getApp()).inject({ method: 'GET', url: found.logo })).headers['content-type']).toBe('image/png');
    // The search characters of the database mean nothing special, and it cannot be used to list everyone.
    expect(await search('%%')).toEqual([]);
    expect(await search('__')).toEqual([]);
    expect((await stranger.req('GET', '/api/public/rescues?q=h')).status).toBe(400);
  });

  it('reaches the coordinators and opens nothing by itself', async () => {
    expect((await stranger.req('POST', '/api/join-requests', { slug: 'happy-tails' })).status).toBe(401);
    await vera.ok('POST', '/api/join-requests', { slug: 'happy-tails', message: 'I live in Cary' });
    await drainJobs();
    expect(await vera.ok('GET', '/api/join-requests')).toMatchObject([{ slug: 'happy-tails', orgName: 'Happy Tails Rescue' }]);
    expect((await vera.req('GET', O)).status).toBe(404);
    expect((await vera.ok('GET', '/api/me')).orgs).toEqual([]);

    expect(await cora.ok('GET', `${O}/join-requests`)).toMatchObject([{ name: 'Vera Volunteer', email: 'vera@volunteers.example', phone: '(919) 555-0100', message: 'I live in Cary' }]);
    expect(mailsTo('cora@happytails.example', 'Vera Volunteer asked to join')).toHaveLength(1);
    expect(mailsTo('dan@drivers.example', 'asked to join')).toHaveLength(0);
    expect((await dan.agent.req('GET', `${O}/join-requests`)).status).toBe(403);
  });

  it('asked again, or withdrawn and asked again, does not tell the coordinators twice', async () => {
    await vera.ok('POST', '/api/join-requests', { slug: 'happy-tails', message: 'I live in Apex now' });
    await vera.ok('DELETE', '/api/join-requests/happy-tails');
    expect(await cora.ok('GET', `${O}/join-requests`)).toEqual([]);
    expect(await vera.ok('GET', '/api/join-requests')).toEqual([]);
    await vera.ok('POST', '/api/join-requests', { slug: 'happy-tails', message: 'I live in Apex now' });
    await drainJobs();
    expect(await cora.ok('GET', `${O}/join-requests`)).toMatchObject([{ message: 'I live in Apex now' }]);
    expect(mailsTo('cora@happytails.example', 'Vera Volunteer asked to join')).toHaveLength(1);
  });

  it('is invisible to, and cannot be answered by, another rescue or a driver', async () => {
    const [{ id }] = await cora.ok('GET', `${O}/join-requests`);
    const olga = await signup('Olga Other', 'olga@other.example');
    await createOrg(olga, 'Other Rescue', 'other');
    expect(await olga.ok('GET', '/api/o/other/join-requests')).toEqual([]);
    expect((await olga.req('POST', `/api/o/other/join-requests/${id}/approve`, {})).status).toBe(404);
    expect((await dan.agent.req('POST', `${O}/join-requests/${id}/approve`, {})).status).toBe(403);
    expect((await vera.req('POST', `${O}/join-requests/${id}/approve`, {})).status).toBe(404);
  });

  it('approved, makes the person a driver with the number they signed up with', async () => {
    const [{ id }] = await cora.ok('GET', `${O}/join-requests`);
    const { userId } = await cora.ok('POST', `${O}/join-requests/${id}/approve`, {});
    await drainJobs();
    expect((await vera.ok('GET', '/api/me')).orgs).toMatchObject([{ slug: 'happy-tails', role: 'driver', status: 'active' }]);
    expect(await cora.ok('GET', `${O}/drivers/${userId}`)).toMatchObject({ phone: '(919) 555-0100', memberStatus: 'active' });
    expect(mailsTo('vera@volunteers.example', 'You are now a driver for Happy Tails Rescue')).toHaveLength(1);
    expect((await cora.req('POST', `${O}/join-requests/${id}/decline`, {})).status).toBe(409);
    expect((await vera.req('POST', '/api/join-requests', { slug: 'happy-tails' })).status).toBe(409);
  });

  it('does not let someone who was removed back in', async () => {
    const me = await vera.ok('GET', '/api/me');
    await cora.ok('PATCH', `${O}/members/${me.user.id}`, { status: 'disabled' });
    expect((await vera.req('POST', '/api/join-requests', { slug: 'happy-tails' })).status).toBe(409);
  });

  it('declined, tells the person and cannot be repeated at once', async () => {
    const walt = await signup('Walt Waiting', 'walt@volunteers.example');
    await walt.ok('POST', '/api/join-requests', { slug: 'happy-tails' });
    const [{ id }] = await cora.ok('GET', `${O}/join-requests`);
    await cora.ok('POST', `${O}/join-requests/${id}/decline`, {});
    await drainJobs();
    expect(mailsTo('walt@volunteers.example', 'not able to add you')).toHaveLength(1);
    expect(await walt.ok('GET', '/api/join-requests')).toEqual([]);
    expect((await walt.req('POST', '/api/join-requests', { slug: 'happy-tails' })).status).toBe(409);
  });

  it('chosen at sign-up, is sent only once the address is confirmed', async () => {
    const nina = new Agent(await getApp());
    const details = { name: 'Nina New', email: 'nina@volunteers.example', password: PASSWORD, phone: '(919) 555-0177' };
    await nina.ok('POST', '/api/auth/signup', { ...details, joinSlug: 'happy-tails', joinMessage: 'Saw your post' });
    await drainJobs();
    expect(await cora.ok('GET', `${O}/join-requests`)).toEqual([]);
    await nina.ok('POST', '/api/auth/verify', { token: linkFor(details.email, 'verify'), password: PASSWORD });
    expect(await cora.ok('GET', `${O}/join-requests`)).toMatchObject([{ name: 'Nina New', message: 'Saw your post' }]);
  });

  it('is dropped when the address is confirmed by resetting the password instead', async () => {
    const pat = new Agent(await getApp());
    const email = 'pat@volunteers.example';
    await pat.ok('POST', '/api/auth/signup', { name: 'Pat Pretended', email, password: PASSWORD, phone: '(919) 555-0178', joinSlug: 'happy-tails' });
    await pat.ok('POST', '/api/auth/forgot', { email });
    await drainJobs();
    await pat.ok('POST', '/api/auth/reset', { token: linkFor(email, 'reset'), password: PASSWORD });
    expect((await cora.ok('GET', `${O}/join-requests`)).map((r: any) => r.name)).toEqual(['Nina New']);
  });

  it('never blocks signing up, even when the rescue stopped taking requests', async () => {
    const quinn = new Agent(await getApp());
    const email = 'quinn@volunteers.example';
    await quinn.ok('POST', '/api/auth/signup', { name: 'Quinn Quick', email, password: PASSWORD, phone: '(919) 555-0179', joinSlug: 'happy-tails' });
    await drainJobs();
    await mode('off');
    await quinn.ok('POST', '/api/auth/verify', { token: linkFor(email, 'verify'), password: PASSWORD });
    expect((await quinn.ok('GET', '/api/me')).user.email).toBe(email);
    // Requests already waiting can still be answered.
    expect((await cora.ok('GET', `${O}/join-requests`)).map((r: any) => r.name)).toEqual(['Nina New']);
  });
});
