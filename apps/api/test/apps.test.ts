import { generateKeyPairSync, verify } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { globalDb } from '../src/db/client.js';
import { deviceTokens } from '../src/db/schema.js';
import { apnsBody, fcmBody, sendNative, signJwt, type NativeTransport } from '../src/notify/native.js';
import { Agent, NYC, RALEIGH, addDriver, createOrg, getApp, inDays, resetDb, signup } from './helpers.js';

const O = '/api/o/happy-tails';
const PASSWORD = 'correct horse battery';
const IOS = 'a'.repeat(64);
const ANDROID = `${'b'.repeat(40)}:APA91b${'c'.repeat(100)}`;

afterAll(async () => {
  await (await getApp()).close();
});

describe('notifications in the phone apps', () => {
  let cora: Agent;
  let coraId: string;
  beforeAll(async () => {
    await resetDb();
    cora = await signup('Cora Coordinator', 'cora@example.test');
    coraId = (await cora.ok('GET', '/api/me')).user.id;
  });
  const tokensOf = async (userId: string) =>
    (await globalDb.select().from(deviceTokens).where(eq(deviceTokens.userId, userId))).map((d) => ({ platform: d.platform, token: d.token, sandbox: d.sandbox }));

  it('a phone registers for the account it is logged in to, and only then', async () => {
    const stranger = new Agent(await getApp());
    expect((await stranger.req('POST', '/api/devices', { platform: 'ios', token: IOS })).status).toBe(401);
    expect((await cora.req('POST', '/api/devices', { platform: 'windows', token: IOS })).status).toBe(400);
    expect((await cora.req('POST', '/api/devices', { platform: 'ios', token: 'no spaces allowed' })).status).toBe(400);
    await cora.ok('POST', '/api/devices', { platform: 'ios', token: IOS });
    await cora.ok('POST', '/api/devices', { platform: 'ios', token: IOS });
    await cora.ok('POST', '/api/devices', { platform: 'android', token: ANDROID });
    expect(await tokensOf(coraId)).toHaveLength(2);
  });

  it('delivers to each phone, and learns which of Apple’s two services an iPhone uses', async () => {
    const calls: string[] = [];
    const transport: NativeTransport = {
      // As Apple answers a phone running a build from Xcode: unknown to the real service, known to the test one.
      apns: async (token, sandbox) => {
        calls.push(`apns ${sandbox ? 'test' : 'real'} ${token.slice(0, 4)}`);
        return sandbox ? { status: 200, reason: '' } : { status: 400, reason: 'BadDeviceToken' };
      },
      fcm: async (token) => {
        calls.push(`fcm ${token.slice(0, 4)}`);
        return { status: 200, reason: '' };
      },
    };
    const payload = { title: 'Drivers needed', body: 'Biscuit, Saturday', url: '/o/happy-tails' };
    expect(await sendNative(coraId, payload, transport)).toBe(2);
    expect(calls).toEqual(['apns real aaaa', 'apns test aaaa', 'fcm bbbb']);
    // The second time it goes straight to the service that worked.
    calls.length = 0;
    expect(await sendNative(coraId, payload, transport)).toBe(2);
    expect(calls).toEqual(['apns test aaaa', 'fcm bbbb']);
  });

  it('forgets a phone the app was removed from, and reports a service that is failing', async () => {
    const gone: NativeTransport = { apns: async () => ({ status: 410, reason: 'Unregistered' }), fcm: async () => ({ status: 200, reason: '' }) };
    expect(await sendNative(coraId, { title: 't', body: 'b', url: null }, gone)).toBe(1);
    expect((await tokensOf(coraId)).map((d) => d.platform)).toEqual(['android']);
    const down: NativeTransport = { apns: null, fcm: async () => ({ status: 503, reason: 'UNAVAILABLE' }) };
    await expect(sendNative(coraId, { title: 't', body: 'b', url: null }, down)).rejects.toThrow('Google answered 503');
    expect(await tokensOf(coraId)).toHaveLength(1);
    // With neither service set up, nothing is attempted.
    expect(await sendNative(coraId, { title: 't', body: 'b', url: null }, { apns: null, fcm: null })).toBe(0);
  });

  it('a phone belongs to whoever logged in on it last, and logging out stops its notifications', async () => {
    const dan = await signup('Dan Driver', 'dan@example.test');
    const danId = (await dan.ok('GET', '/api/me')).user.id;
    await dan.ok('POST', '/api/devices', { platform: 'android', token: ANDROID });
    expect(await tokensOf(coraId)).toHaveLength(0);
    expect(await tokensOf(danId)).toHaveLength(1);
    // Somebody else cannot remove it.
    await cora.ok('DELETE', '/api/devices', { token: ANDROID });
    expect(await tokensOf(danId)).toHaveLength(1);
    await dan.ok('POST', '/api/auth/logout', { deviceToken: ANDROID });
    expect(await tokensOf(danId)).toHaveLength(0);
  });

  it('builds the messages and signatures Apple and Google expect', () => {
    expect(apnsBody({ title: 'T', body: 'B', url: null })).toEqual({ aps: { alert: { title: 'T', body: 'B' }, sound: 'default' }, url: '/app' });
    expect(fcmBody('tok', { title: 'T', body: 'B', url: '/o/x' }).message).toMatchObject({ token: 'tok', data: { url: '/o/x' } });
    const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
    const jwt = signJwt('ES256', privateKey, { kid: 'KEY123' }, { iss: 'TEAM', iat: 1 });
    const [head, body, signature] = jwt.split('.') as [string, string, string];
    expect(JSON.parse(Buffer.from(head, 'base64url').toString())).toEqual({ alg: 'ES256', typ: 'JWT', kid: 'KEY123' });
    expect(Buffer.from(signature, 'base64url')).toHaveLength(64);
    expect(verify('sha256', Buffer.from(`${head}.${body}`), { key: publicKey, dsaEncoding: 'ieee-p1363' }, Buffer.from(signature, 'base64url'))).toBe(true);
  });

  it('tells Apple which pages open the app, and Android nothing until the app’s certificate is known', async () => {
    const app = await getApp();
    const apple = (await app.inject({ method: 'GET', url: '/.well-known/apple-app-site-association' })).json();
    expect(apple.applinks.details[0].appIDs).toEqual(['54PAT44GP7.org.petxport.app']);
    expect(apple.applinks.details[0].components).toContainEqual({ '/': '/invite/*' });
    expect(apple.applinks.details[0].components).not.toContainEqual({ '/': '/s/*' });
    expect((await app.inject({ method: 'GET', url: '/.well-known/assetlinks.json' })).statusCode).toBe(404);
  });
});

describe('deleting an account', () => {
  let cora: Agent;
  let dan: { agent: Agent; userId: string };
  beforeAll(async () => {
    await resetDb();
    cora = await signup('Cora Coordinator', 'cora@example.test');
    await createOrg(cora, 'Happy Tails', 'happy-tails');
    dan = await addDriver(cora, O, 'Dan Driver', 'dan@example.test');
  });

  it('needs the password', async () => {
    expect((await dan.agent.req('DELETE', '/api/me', { password: 'not it' })).status).toBe(400);
    expect((await dan.agent.req('GET', '/api/me')).status).toBe(200);
  });

  it('is refused while the person is the only admin of a rescue with other members', async () => {
    const res = await cora.req('DELETE', '/api/me', { password: PASSWORD });
    expect(res.status).toBe(409);
    expect(res.body.error).toContain('only admin of Happy Tails');
    expect((await cora.req('GET', O)).status).toBe(200);
  });

  it('frees the legs a driver had agreed to, removes what they wrote, and leaves the rescue’s records', async () => {
    const t = await cora.ok('POST', `${O}/transports`, { title: 'Biscuit to Brooklyn', origin: RALEIGH, destination: NYC, departAt: inDays(5) });
    const detail = await cora.ok('GET', `${O}/transports/${t.id}`);
    for (const leg of detail.legs) await cora.ok('POST', `${O}/transports/${t.id}/legs/${leg.id}/assign`, { userId: dan.userId });
    await dan.agent.ok('POST', `${O}/transports/${t.id}/messages`, { body: 'See you Saturday' });
    await dan.agent.ok('POST', '/api/devices', { platform: 'ios', token: IOS });
    expect((await cora.ok('GET', `${O}/transports/${t.id}`)).status).toBe('scheduled');

    await dan.agent.ok('DELETE', '/api/me', { password: PASSWORD });

    expect((await dan.agent.req('GET', '/api/me')).status).toBe(401);
    const again = new Agent(await getApp());
    expect((await again.req('POST', '/api/auth/login', { email: 'dan@example.test', password: PASSWORD })).status).toBeGreaterThanOrEqual(400);
    const after = await cora.ok('GET', `${O}/transports/${t.id}`);
    expect(after.status).toBe('recruiting');
    expect(after.legs.every((l: { status: string; driver: unknown }) => l.status === 'open' && !l.driver)).toBe(true);
    expect(await cora.ok('GET', `${O}/transports/${t.id}/messages`)).toHaveLength(0);
    expect((await cora.ok('GET', `${O}/drivers`)).some((d: { email: string }) => d.email === 'dan@example.test')).toBe(false);
    expect(await globalDb.select().from(deviceTokens)).toHaveLength(0);
  });

  it('passes a departing coordinator’s transports to an admin', async () => {
    const eve = await addDriver(cora, O, 'Eve Coordinator', 'eve@example.test');
    await cora.ok('PATCH', `${O}/members/${eve.userId}`, { role: 'coordinator' });
    const t = await eve.agent.ok('POST', `${O}/transports`, { title: 'Gravy to Queens', origin: RALEIGH, destination: NYC, departAt: inDays(6) });
    await eve.agent.ok('DELETE', '/api/me', { password: PASSWORD });
    expect((await cora.ok('GET', `${O}/transports/${t.id}`)).title).toBe('Gravy to Queens');
  });

  it('takes a rescue with it when nobody else belongs to it', async () => {
    const solo = await signup('Sol Solo', 'sol@example.test');
    await createOrg(solo, 'Just Me Rescue', 'just-me');
    await solo.ok('DELETE', '/api/me', { password: PASSWORD });
    const other = await signup('Other Person', 'other@example.test');
    // The web address is free again.
    await createOrg(other, 'Just Me Rescue', 'just-me');
  });
});
