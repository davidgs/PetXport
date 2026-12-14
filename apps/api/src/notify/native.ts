import { createPrivateKey, sign, type KeyObject } from 'node:crypto';
import { readFileSync } from 'node:fs';
import http2 from 'node:http2';
import { eq } from 'drizzle-orm';
import { globalDb } from '../db/client.js';
import { deviceTokens } from '../db/schema.js';
import { env, features } from '../env.js';

/**
 * Notifications for the iPhone and Android apps. Apple's and Google's services are called
 * directly; each needs its own credentials (see .env.example), and each is off without them.
 */

export type NativePayload = { title: string; body: string; url: string | null };
type Answer = { status: number; reason: string };

/** How the two services are reached. Tests pass their own. */
export type NativeTransport = {
  apns: ((token: string, sandbox: boolean, payload: NativePayload) => Promise<Answer>) | null;
  fcm: ((token: string, payload: NativePayload) => Promise<Answer>) | null;
};

const b64url = (data: Buffer | string) => Buffer.from(data).toString('base64url');

/** A signed token of the kind both services accept in place of a password. */
export function signJwt(alg: 'ES256' | 'RS256', key: KeyObject, header: Record<string, string>, claims: Record<string, unknown>): string {
  const head = b64url(JSON.stringify({ alg, typ: 'JWT', ...header }));
  const body = b64url(JSON.stringify(claims));
  const signature = sign('sha256', Buffer.from(`${head}.${body}`), alg === 'ES256' ? { key, dsaEncoding: 'ieee-p1363' } : key);
  return `${head}.${body}.${b64url(signature)}`;
}

// ----- Apple -----

let apnsKey: KeyObject | null = null;
let apnsJwt = { value: '', madeAt: 0 };

function apnsToken(): string {
  // Apple accepts a token for an hour and objects to a new one more than once every 20 minutes.
  if (apnsJwt.value && Date.now() - apnsJwt.madeAt < 40 * 60_000) return apnsJwt.value;
  apnsKey ??= createPrivateKey(readFileSync(env.apnsKeyFile));
  const now = Date.now();
  apnsJwt = { value: signJwt('ES256', apnsKey, { kid: env.apnsKeyId }, { iss: env.apnsTeamId, iat: Math.floor(now / 1000) }), madeAt: now };
  return apnsJwt.value;
}

export const apnsBody = (p: NativePayload) => ({ aps: { alert: { title: p.title, body: p.body }, sound: 'default' }, url: p.url ?? '/app' });

function sendApns(token: string, sandbox: boolean, payload: NativePayload): Promise<Answer> {
  return new Promise((resolve, reject) => {
    const session = http2.connect(sandbox ? 'https://api.sandbox.push.apple.com' : 'https://api.push.apple.com');
    const fail = (err: Error) => {
      session.destroy();
      reject(err);
    };
    session.on('error', fail);
    session.setTimeout(10_000, () => fail(new Error('Apple did not answer in time')));
    const req = session.request({
      ':method': 'POST',
      ':path': `/3/device/${token}`,
      authorization: `bearer ${apnsToken()}`,
      'apns-topic': env.apnsTopic,
      'apns-push-type': 'alert',
      'apns-priority': '10',
      'apns-expiration': String(Math.floor(Date.now() / 1000) + 3600),
      'content-type': 'application/json',
    });
    let status = 0;
    let text = '';
    req.on('response', (headers) => (status = Number(headers[':status'])));
    req.on('data', (chunk) => (text += chunk));
    req.on('error', fail);
    req.on('end', () => {
      session.close();
      let reason = '';
      try {
        reason = text ? ((JSON.parse(text) as { reason?: string }).reason ?? '') : '';
      } catch {
        reason = text.slice(0, 100);
      }
      resolve({ status, reason });
    });
    req.end(JSON.stringify(apnsBody(payload)));
  });
}

// ----- Google -----

type ServiceAccount = { client_email: string; private_key: string; project_id: string };
let fcmAccount: ServiceAccount | null = null;
let fcmAccess = { value: '', expiresAt: 0 };

async function fcmAccessToken(account: ServiceAccount): Promise<string> {
  if (fcmAccess.value && Date.now() < fcmAccess.expiresAt - 60_000) return fcmAccess.value;
  const now = Math.floor(Date.now() / 1000);
  const assertion = signJwt('RS256', createPrivateKey(account.private_key), {}, {
    iss: account.client_email,
    scope: 'https://www.googleapis.com/auth/firebase.messaging',
    aud: 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600,
  });
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }),
    signal: AbortSignal.timeout(10_000),
  });
  const data = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number };
  if (!res.ok || !data.access_token) throw new Error(`Google refused the service account (HTTP ${res.status})`);
  fcmAccess = { value: data.access_token, expiresAt: Date.now() + (data.expires_in ?? 3600) * 1000 };
  return fcmAccess.value;
}

export const fcmBody = (token: string, p: NativePayload) => ({
  message: { token, notification: { title: p.title, body: p.body }, data: { url: p.url ?? '/app' }, android: { priority: 'HIGH' } },
});

async function sendFcm(token: string, payload: NativePayload): Promise<Answer> {
  fcmAccount ??= JSON.parse(readFileSync(env.fcmServiceAccountFile, 'utf8')) as ServiceAccount;
  const res = await fetch(`https://fcm.googleapis.com/v1/projects/${fcmAccount.project_id}/messages:send`, {
    method: 'POST',
    headers: { authorization: `Bearer ${await fcmAccessToken(fcmAccount)}`, 'content-type': 'application/json' },
    body: JSON.stringify(fcmBody(token, payload)),
    signal: AbortSignal.timeout(10_000),
  });
  const data = (await res.json().catch(() => ({}))) as { error?: { status?: string } };
  return { status: res.status, reason: data.error?.status ?? '' };
}

const realTransport = (): NativeTransport => ({ apns: features.apns ? sendApns : null, fcm: features.fcm ? sendFcm : null });

/** Sends to every phone the user has the app on. Returns how many deliveries were accepted. */
export async function sendNative(userId: string, payload: NativePayload, transport: NativeTransport = realTransport()): Promise<number> {
  if (!transport.apns && !transport.fcm) return 0;
  const devices = await globalDb.select().from(deviceTokens).where(eq(deviceTokens.userId, userId));
  const forget = (id: string) => globalDb.delete(deviceTokens).where(eq(deviceTokens.id, id));
  let sent = 0;
  let firstError: Error | null = null;
  for (const device of devices) {
    try {
      if (device.platform === 'ios' && transport.apns) {
        // A build run from Xcode registers with Apple's test service, a store build with the real one.
        // Nothing on the phone says which, so the first delivery finds out and it is remembered.
        const order = device.sandbox === null ? [false, true] : [device.sandbox];
        let answer: Answer = { status: 0, reason: '' };
        for (const sandbox of order) {
          answer = await transport.apns(device.token, sandbox, payload);
          if (answer.status === 200) {
            if (device.sandbox !== sandbox) await globalDb.update(deviceTokens).set({ sandbox }).where(eq(deviceTokens.id, device.id));
            break;
          }
          if (answer.reason !== 'BadDeviceToken') break;
        }
        if (answer.status === 200) sent++;
        // The app was removed, or the token never belonged to this app.
        else if (answer.status === 410 || answer.reason === 'BadDeviceToken' || answer.reason === 'Unregistered') await forget(device.id);
        else throw new Error(`Apple answered ${answer.status} ${answer.reason}`.trim());
      } else if (device.platform === 'android' && transport.fcm) {
        const answer = await transport.fcm(device.token, payload);
        if (answer.status === 200) sent++;
        else if (answer.status === 404 || answer.reason === 'UNREGISTERED') await forget(device.id);
        else throw new Error(`Google answered ${answer.status} ${answer.reason}`.trim());
      }
    } catch (err) {
      // One phone failing must not stop the others.
      firstError ??= err instanceof Error ? err : new Error(String(err));
    }
  }
  if (sent === 0 && firstError) throw firstError;
  return sent;
}
