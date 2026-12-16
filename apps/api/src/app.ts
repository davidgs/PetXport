import { PUBLIC_PATHS, STATCOUNTER } from '@petxport/shared';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import cookie from '@fastify/cookie';
import rateLimit from '@fastify/rate-limit';
import fastifyStatic from '@fastify/static';
import websocket from '@fastify/websocket';
import { and, eq } from 'drizzle-orm';
import Fastify, { type FastifyInstance } from 'fastify';
import { ZodError } from 'zod';
import { globalDb, withOrg } from './db/client.js';
import { memberships, organizations } from './db/schema.js';
import { env, repoRoot, features } from './env.js';
import { userFromRequest } from './lib/auth.js';
import { HttpError, forbidden, notFound, requireUser } from './lib/http.js';
import { adminRoutes } from './routes/admin.js';
import { authRoutes } from './routes/auth.js';
import { animalRoutes } from './routes/animals.js';
import { publicShareRoutes, publicView, shareRoutes, shareUrl } from './routes/share.js';
import { chatRoutes, chatSocket } from './routes/chat.js';
import { driverRoutes } from './routes/drivers.js';
import { adminEraseRoutes, eraseRoutes, publicEraseRoutes } from './routes/erase.js';
import { joinRoutes, publicJoinRoutes } from './routes/join.js';
import { orgRoutes } from './routes/orgs.js';
import { securityRoutes } from './routes/security.js';
import { transportRoutes } from './routes/transports.js';
import { webhookRoutes } from './routes/webhooks.js';

/** The iPhone app, as Apple names it. Neither part is a secret; both are public in the App Store. */
const IOS_APP = '54PAT44GP7.org.petxport.app';
const ANDROID_APP = 'org.petxport.app';
/** Pages that open in the phone apps. The Android app lists the same ones in its manifest. */
const APP_LINK_PATHS = ['/app', '/account', '/o/*', '/invite/*', '/reset/*', '/verify/*'];

export async function buildApp(): Promise<FastifyInstance> {
  const app = Fastify({
    logger: env.isTest
      ? false
      : {
          level: env.isProduction ? 'info' : 'warn',
          serializers: {
            // Invitation, reset and confirmation links are as good as a password; keep them out of the log.
            req: (req) => ({
              method: req.method,
              url: req.url.replace(/\/(invites?|reset|verify)\/[^/?#]+/g, '/$1/[redacted]'),
              remoteAddress: req.ip,
            }),
          },
        },
    trustProxy: env.trustProxy,
    bodyLimit: 1_048_576,
  });

  await app.register(cookie);
  await app.register(websocket, { options: { maxPayload: 4096 } });
  await app.register(rateLimit, {
    global: true,
    max: env.isTest ? 1_000_000 : 600,
    timeWindow: '1 minute',
    // Runs after the session is read, so a signed-in person has their own allowance wherever they connect from.
    hook: 'preHandler',
    keyGenerator: (req) => req.user?.id ?? req.ip,
  });

  app.decorateRequest('user', null);
  app.decorateRequest('org', null);
  app.decorateRequest('role', null);

  // Sent with every response.
  const tiles = 'https://tiles.openfreemap.org';
  const csp = [
    "default-src 'self'",
    "script-src 'self'",
    // MapLibre positions markers with inline styles.
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob: ${tiles}`,
    "font-src 'self'",
    `connect-src 'self' ${env.appOrigin.replace(/^http/, 'ws')} ${tiles}`,
    "worker-src 'self' blob:",
    "child-src blob:",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
  // The public pages of the site named in STATCOUNTER may load its visitor counter. Nothing else may:
  // not the log-in pages, not the app, and not a copy of this software running anywhere else.
  const counted = new URL(env.appUrl).hostname === STATCOUNTER.host;
  const publicCsp = csp
    .replace("script-src 'self'", "script-src 'self' https://www.statcounter.com")
    .replace("img-src 'self'", "img-src 'self' https://c.statcounter.com")
    .replace("connect-src 'self'", "connect-src 'self' https://c.statcounter.com");
  const isPublicPage = (url: string) => (PUBLIC_PATHS as readonly string[]).includes(url.split(/[?#]/)[0]!.replace(/\/+$/, '') || '/');
  app.addHook('onSend', async (req, reply) => {
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('X-Frame-Options', 'DENY');
    // Invitation and reset links carry a secret in the URL; never pass it on as a referrer.
    reply.header('Referrer-Policy', 'no-referrer');
    reply.header('Permissions-Policy', 'geolocation=(self), camera=(), microphone=(), payment=()');
    reply.header('Cross-Origin-Opener-Policy', 'same-origin');
    if (!reply.hasHeader('Content-Security-Policy')) reply.header('Content-Security-Policy', counted && isPublicPage(req.url) ? publicCsp : csp);
    if (env.appUrl.startsWith('https://')) reply.header('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    // API answers hold personal data: keep them out of shared and back-button caches.
    if (req.url.startsWith('/api/') && !reply.hasHeader('Cache-Control')) reply.header('Cache-Control', 'no-store');
  });

  app.addHook('onRequest', async (req) => {
    if (!req.url.startsWith('/api/')) return;
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      // Second line of defence behind SameSite cookies: a browser on another site cannot change anything.
      const origin = req.headers.origin;
      if ((origin && origin !== env.appOrigin) || req.headers['sec-fetch-site'] === 'cross-site') {
        throw new HttpError(403, 'This request did not come from the PetXport site. (If you run this server, check that APP_URL matches the address in the browser.)');
      }
    }
    // Cookies are SameSite=Lax; requiring JSON bodies as well means a cross-site form cannot change anything.
    if (req.method !== 'GET' && req.method !== 'HEAD' && req.headers['content-length'] && req.headers['content-length'] !== '0') {
      const type = req.headers['content-type'] ?? '';
      if (!type.startsWith('application/json')) throw new HttpError(415, 'Send JSON.');
    }
    req.user = await userFromRequest(req);
  });

  app.setErrorHandler((err: Error & { code?: string; statusCode?: number }, req, reply) => {
    if (err instanceof HttpError) return reply.status(err.status).send({ error: err.message });
    if (err instanceof ZodError) {
      const issue = err.issues[0];
      const field = issue?.path.join('.');
      return reply.status(400).send({ error: field ? `${field}: ${issue?.message}` : (issue?.message ?? 'Invalid input') });
    }
    // An id that is not a UUID can never match a row.
    if (err.code === '22P02') return reply.status(404).send({ error: 'Not found' });
    if (err.statusCode && err.statusCode < 500) return reply.status(err.statusCode).send({ error: err.message });
    req.log.error(err);
    if (env.isTest) console.error(err);
    return reply.status(500).send({ error: 'Something went wrong on the server.' });
  });

  app.get('/api/health', async () => ({ ok: true }));
  // What the sign-up and invitation pages need to know before anyone is logged in.
  // Tells Apple which iPhone app may use passkeys saved for this site: Apple team ID, then the app's identifier.
  app.get('/.well-known/apple-app-site-association', async (_req, reply) =>
    reply
      .header('Content-Type', 'application/json')
      .header('Cache-Control', 'public, max-age=3600')
      .send({
        webcredentials: { apps: [IOS_APP] },
        // Links to these pages open the app when it is installed. Public pages stay in the browser.
        applinks: { details: [{ appIDs: [IOS_APP], components: APP_LINK_PATHS.map((path) => ({ '/': path })) }] },
      }),
  );

  // The same for Android, which also wants the fingerprint of the certificate the app is signed with.
  app.get('/.well-known/assetlinks.json', async (_req, reply) => {
    if (env.androidCertFingerprints.length === 0) return reply.status(404).send({ error: 'Not found' });
    return reply.header('Cache-Control', 'public, max-age=3600').send([
      {
        relation: ['delegate_permission/common.handle_all_urls'],
        target: { namespace: 'android_app', package_name: ANDROID_APP, sha256_cert_fingerprints: env.androidCertFingerprints },
      },
    ]);
  });

  app.get('/api/features', async () => ({ sms: features.sms }));

  await app.register(authRoutes);
  await app.register(adminRoutes);
  await app.register(securityRoutes);
  await app.register(webhookRoutes);
  await app.register(publicShareRoutes);
  await app.register(publicJoinRoutes);
  await app.register(publicEraseRoutes);
  await app.register(adminEraseRoutes);
  await app.register(chatSocket);

  // Everything below /api/o/:slug runs inside one organization.
  await app.register(
    async (scoped) => {
      scoped.addHook('preHandler', async (req) => {
        const user = requireUser(req);
        const { slug } = req.params as { slug: string };
        const [org] = await globalDb.select().from(organizations).where(eq(organizations.slug, slug));
        // The same answer whether the organization does not exist or the user is not in it.
        if (!org || (org.disabledAt && !user.isPlatformAdmin)) throw notFound('Organization not found.');
        const [member] = await withOrg(org.id, user.id, (tx) =>
          tx
            .select({ role: memberships.role })
            .from(memberships)
            .where(and(eq(memberships.orgId, org.id), eq(memberships.userId, user.id), eq(memberships.status, 'active'))),
        );
        // A platform admin can look into any organization, suspended ones included, but only look:
        // they see what its administrators see and cannot change anything from outside.
        const observer = user.isPlatformAdmin && (!member || Boolean(org.disabledAt));
        if (!member && !observer) throw notFound('Organization not found.');
        if (observer && req.method !== 'GET' && req.method !== 'HEAD') {
          throw forbidden('You are looking at this organization as platform admin. You can see everything in it, but not change it.');
        }
        req.org = org;
        req.role = observer ? 'admin' : member!.role;
        req.observer = observer;
      });
      await scoped.register(orgRoutes);
      await scoped.register(driverRoutes);
      await scoped.register(transportRoutes);
      await scoped.register(chatRoutes);
      await scoped.register(animalRoutes);
      await scoped.register(shareRoutes);
      await scoped.register(joinRoutes);
      await scoped.register(eraseRoutes);
    },
    { prefix: '/api/o/:slug' },
  );

  // In production the built web app is served by this same process.
  const webDist = path.join(repoRoot, 'apps/web/dist');
  if (existsSync(path.join(webDist, 'index.html'))) {
    await app.register(fastifyStatic, { root: webDist, wildcard: false });
    // A shared transport's page is the same app, but Facebook and the like never run it: they read
    // the title, description and picture straight from the HTML, so those are written in here.
    const indexHtml = readFileSync(path.join(webDist, 'index.html'), 'utf8');
    const attr = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    app.get('/s/:slug/:token', async (req, reply) => {
      const { slug, token } = req.params as { slug: string; token: string };
      const view = await publicView(slug, token).catch(() => null);
      let html = indexHtml;
      if (view) {
        const names = view.animals.map((a) => a.name);
        const who = names.length === 0 ? 'A pet' : names.length <= 2 ? names.join(' and ') : `${names[0]} and ${names.length - 1} friends`;
        const open = view.legs.filter((l) => l.open).length;
        const when = new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: view.timezone }).format(new Date(view.departAt));
        const title = view.state === 'open' ? `${who} ${names.length > 1 ? 'need' : 'needs'} a ride: ${view.origin} to ${view.destination}` : `${view.title} · ${view.orgName}`;
        // Kept to one plain sentence: the card has room for little more, and the legs go in the words of the post.
        const description =
          view.state === 'open'
            ? `${view.orgName} needs ${open === 1 ? 'a volunteer driver for 1 leg' : `volunteer drivers for ${open} legs`} on ${when}. Each leg is a couple of hours. Can you help?`
            : view.state === 'filled'
              ? `Every leg of this transport has a driver. Thank you to everyone who offered.`
              : `This transport is no longer looking for drivers.`;
        const picture = view.animals.find((a) => a.photo)?.photo;
        const image = picture ? `${env.appUrl}${picture}` : `${env.appUrl}/icon-512.png`;
        const tags = [
          `<meta property="og:title" content="${attr(title)}" />`,
          `<meta property="og:description" content="${attr(description)}" />`,
          `<meta property="og:type" content="website" />`,
          `<meta property="og:url" content="${attr(shareUrl(slug, token))}" />`,
          `<meta property="og:site_name" content="PetXport" />`,
          `<meta property="og:image" content="${attr(image)}" />`,
          `<meta name="twitter:card" content="summary" />`,
          `<meta name="description" content="${attr(description)}" />`,
        ].join('\n    ');
        html = html
          .replace(/\s*<meta (?:property="og:[^"]*"|name="description")[^>]*>/g, '')
          .replace(/<title>[^<]*<\/title>/, `<title>${attr(title)}</title>\n    ${tags}`);
      }
      // Not indexed by search engines: the link is for the people it is shared with.
      return reply.header('X-Robots-Tag', 'noindex').header('Cache-Control', 'no-cache').type('text/html; charset=utf-8').send(html);
    });
    app.setNotFoundHandler((req, reply) => {
      if (req.method !== 'GET' || req.url.startsWith('/api/')) return reply.status(404).send({ error: 'Not found' });
      return reply.sendFile('index.html');
    });
  } else {
    app.setNotFoundHandler((_req, reply) => reply.status(404).send({ error: 'Not found' }));
  }

  return app;
}
