/**
 * Creates the rescue that Apple's and Google's reviewers log in to: "Review Rescue", with one
 * admin, a few made-up drivers and a transport to look at. Safe to run on the live server:
 *
 *   node apps/api/dist/review-account.js reviewer@example.org     (on the server)
 *   pnpm review-account reviewer@example.org                      (in development)
 *
 * The address must be one you receive mail at and must not have a PetXport account yet. No
 * password is chosen here: afterwards, use "Forgot your password?" on the log-in page with that
 * address to set one, and give the address and that password to the stores.
 *
 * Nothing is emailed or texted while this runs, and the made-up drivers have addresses that
 * cannot receive mail and have their notifications switched off.
 */
import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { buildApp } from '../app.js';
import { env } from '../env.js';
import { holdJobs, runHeldJobs } from '../lib/jobs.js';
import { outbox } from '../notify/email.js';
import { pool } from './client.js';

const SLUG = 'review-rescue';
const DAYS_AHEAD = 120;

const parsed = z.string().trim().toLowerCase().email().safeParse(process.argv[2] ?? '');
if (!parsed.success) {
  console.error('Give the email address for the reviewers\' account, for example:\n  review-account reviewer@example.org');
  process.exit(1);
}
const adminEmail = parsed.data;

// The running server must not send this script's messages, and neither must this script.
holdJobs();
env.smtpUrl = '';
// The reviewers' admin creates the organization, which is normally by invitation only.
env.allowOrgSignup = true;

const app = await buildApp();
const log = console.log;
console.log = () => undefined; // the held emails carry sign-in links; keep them out of the terminal

async function call(cookie: string, method: string, url: string, body?: unknown) {
  const res = await app.inject({
    method: method as 'GET',
    url,
    headers: { ...(cookie ? { cookie } : {}), ...(body !== undefined ? { 'content-type': 'application/json' } : {}) },
    payload: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (res.statusCode >= 300) throw new Error(`${method} ${url} -> ${res.statusCode} ${res.body}`);
  const set = res.headers['set-cookie'];
  const first = Array.isArray(set) ? set[0] : set;
  return { body: res.json(), cookie: first ? first.split(';')[0]! : cookie };
}

/** The link in the newest held email to this address. */
async function linkToken(to: string, kind: 'verify' | 'invite'): Promise<string> {
  await runHeldJobs();
  const email = [...outbox].reverse().find((e) => e.to === to);
  const token = email?.text.match(new RegExp(`/${kind}/([\\w-]+)`))?.[1];
  if (!token) throw new Error(`No ${kind} link was produced for ${to}.`);
  return token;
}

// Each account gets a long random password that is never shown; the admin's is replaced by the owner afterwards.
const throwaway = () => randomBytes(24).toString('base64url');

try {
  const org = await pool.query('select 1 from organizations where slug = $1', [SLUG]);
  const user = await pool.query('select 1 from users where email = $1', [adminEmail]);
  if (org.rowCount) {
    log(`The review rescue already exists at /o/${SLUG}. Nothing to do.`);
  } else if (user.rowCount) {
    log(`${adminEmail} already has a PetXport account. Use an address that does not, so the reviewers see only the review rescue.`);
    process.exitCode = 1;
  } else {
    const adminPassword = throwaway();
    await call('', 'POST', '/api/auth/signup', { name: 'Robin Reviewer', email: adminEmail, password: adminPassword, phone: '(919) 555-0100' });
    const admin = (await call('', 'POST', '/api/auth/verify', { token: await linkToken(adminEmail, 'verify'), password: adminPassword })).cookie;
    await call(admin, 'POST', '/api/orgs', { name: 'Review Rescue', slug: SLUG });
    const O = `/api/o/${SLUG}`;

    const roster = [
      ['Ravi Patel', 'ravi', 'Raleigh, NC', 35.7796, -78.6382, 'Honda CR-V', 'large'],
      ['Maya Brooks', 'maya', 'South Hill, VA', 36.7265, -78.1289, 'Subaru Outback', 'xlarge'],
      ['Noor Haddad', 'noor', 'Fredericksburg, VA', 38.3032, -77.4605, 'Toyota Sienna', 'xlarge'],
      ['Theo Lindqvist', 'theo', 'Baltimore, MD', 39.2904, -76.6122, 'Ford Escape', 'medium'],
    ] as const;
    const drivers: { cookie: string; userId: string }[] = [];
    for (const [name, id, town, lat, lng, vehicle, size] of roster) {
      // ".invalid" can never receive mail.
      const email = `${id}@review-rescue.invalid`;
      const { body } = await call(admin, 'POST', `${O}/drivers`, {
        name,
        email,
        homeAddress: town,
        homeLat: lat,
        homeLng: lng,
        maxMiles: 60,
        vehicle,
        crateCapacity: 2,
        maxAnimalSize: size,
        availability: 'Weekends',
        notifyEmail: false,
        notifySms: false,
        notifyPush: false,
      });
      const accepted = await call('', 'POST', `/api/invites/${await linkToken(email, 'invite')}/accept`, { password: throwaway(), phone: '(919) 555-0101' });
      drivers.push({ cookie: accepted.cookie, userId: body.userId });
    }

    const depart = new Date(Date.now() + DAYS_AHEAD * 86400_000);
    depart.setHours(8, 0, 0, 0);
    log('Planning a route (uses the routing service, may take a few seconds)…');
    const { body: created } = await call(admin, 'POST', `${O}/transports`, {
      title: 'Biscuit and Gravy to their foster in Brooklyn',
      origin: { name: 'Raleigh, NC', lat: 35.7796, lng: -78.6382 },
      destination: { name: 'Brooklyn, NY', lat: 40.6526, lng: -73.9497 },
      departAt: depart.toISOString(),
      notes: 'Paperwork travels in the blue folder. Please send a photo to the team chat at each handoff.',
      animals: [
        { name: 'Biscuit', breed: 'Beagle mix', size: 'small', notes: 'Shy at first. Loves cheese.' },
        { name: 'Gravy', breed: 'Lab mix', size: 'large', notes: 'Gets car sick: no food 2 hours before.' },
      ],
    });
    const T = `${O}/transports/${created.id}`;
    await call(admin, 'POST', `${T}/request-volunteers`, { audience: 'all', message: 'Two sweet dogs heading to a wonderful foster. Any leg helps!' });
    const { body: detail } = await call(admin, 'GET', T);
    const legs = detail.legs as { id: string }[];
    // Leg 1 is confirmed, leg 2 has two offers waiting, the rest are open.
    if (legs[0]) await call(admin, 'POST', `${T}/legs/${legs[0].id}/assign`, { userId: drivers[0]!.userId });
    if (legs[1]) {
      await call(drivers[1]!.cookie, 'POST', `${T}/legs/${legs[1].id}/offers`, { note: 'I have a large crate.' });
      await call(drivers[2]!.cookie, 'POST', `${T}/legs/${legs[1].id}/offers`, {});
    }
    await call(admin, 'POST', `${T}/messages`, { body: 'Thanks for taking the first leg, Ravi! I will bring the dogs to the pickup at 7:45.' });
    await call(drivers[0]!.cookie, 'POST', `${T}/messages`, { body: 'Happy to help. See you then.' });
    await runHeldJobs();
    // The script's own log-ins are not left open.
    await pool.query('delete from sessions where user_id = any($1::uuid[]) or user_id = (select id from users where email = $2)', [drivers.map((d) => d.userId), adminEmail]);
    log(`Done: /o/${SLUG} is ready, with ${adminEmail} as its admin.`);
    log(`Now open ${env.appUrl}/login, choose "Forgot your password?" and enter ${adminEmail} to set the password.`);
  }
} finally {
  await app.close();
  await pool.end();
}
