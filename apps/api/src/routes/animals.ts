import { MAX_PHOTO_BYTES, animalSchema, photoSchema, type AnimalState, type ListedAnimal } from '@petxport/shared';
import { and, desc, eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { animalPhotos, transportAnimals, transports } from '../db/schema.js';
import { animalPhotoPath, badRequest, notFound, orgCtx, parse, requireManage } from '../lib/http.js';
import { sendPhoto, sniffImage } from './orgs.js';
import { animalIsWaiting } from './transports.js';

const idParam = z.object({ animalId: z.string().uuid() });

/**
 * The organization's own list of animals: those waiting for a transport, those on one, and
 * every one it has moved. Coordinators only; drivers see an animal on the transport it travels on.
 */
export async function animalRoutes(app: FastifyInstance): Promise<void> {
  app.get('/animals', async (req): Promise<ListedAnimal[]> => {
    const c = orgCtx(req);
    requireManage(c);
    const rows = await c.db((tx) =>
      tx
        .select({ a: transportAnimals, t: { id: transports.id, title: transports.title, status: transports.status, departAt: transports.departAt, originName: transports.originName, destName: transports.destName } })
        .from(transportAnimals)
        .leftJoin(transports, eq(transports.id, transportAnimals.transportId))
        .orderBy(desc(transportAnimals.createdAt)),
    );
    return rows.map(({ a, t }) => {
      const state: AnimalState = !t || t.status === 'cancelled' ? 'waiting' : t.status === 'completed' ? 'moved' : 'planned';
      return {
        id: a.id,
        name: a.name,
        photo: animalPhotoPath(c.org.slug, a.id, a.photoUpdatedAt),
        species: a.species,
        breed: a.breed,
        size: a.size,
        notes: a.notes,
        createdAt: a.createdAt.toISOString(),
        state,
        // A cancelled transport is not where the animal is going any more.
        transport: t && state !== 'waiting' ? { ...t, departAt: t.departAt.toISOString() } : null,
      };
    });
  });

  /** Lists an animal before there is a transport for it. */
  app.post('/animals', async (req) => {
    const c = orgCtx(req);
    requireManage(c);
    const input = parse(animalSchema, req.body);
    const [a] = await c.db((tx) => tx.insert(transportAnimals).values({ ...input, orgId: c.org.id }).returning({ id: transportAnimals.id }));
    return { id: a!.id };
  });

  app.put('/animals/:animalId', async (req) => {
    const c = orgCtx(req);
    requireManage(c);
    const { animalId } = parse(idParam, req.params);
    const input = parse(animalSchema, req.body);
    const updated = await c.db((tx) => tx.update(transportAnimals).set(input).where(eq(transportAnimals.id, animalId)).returning({ id: transportAnimals.id }));
    if (updated.length === 0) throw notFound('Animal not found.');
    return { ok: true };
  });

  // ----- picture -----

  /** Anyone in the organization may see it: drivers are shown the animal on requests and on their transport. */
  app.get('/animals/:animalId/photo', async (req, reply) => {
    const c = orgCtx(req);
    const { animalId } = parse(idParam, req.params);
    const [photo] = await c.db((tx) => tx.select().from(animalPhotos).where(eq(animalPhotos.animalId, animalId)));
    if (!photo) throw notFound();
    return sendPhoto(reply, photo);
  });

  app.put('/animals/:animalId/photo', async (req) => {
    const c = orgCtx(req);
    requireManage(c);
    const { animalId } = parse(idParam, req.params);
    const data = Buffer.from(parse(photoSchema, req.body).data, 'base64');
    if (data.length > MAX_PHOTO_BYTES) throw badRequest('That picture is too large. Use one under 200 KB.');
    const contentType = sniffImage(data);
    if (!contentType) throw badRequest('That file is not a picture we can use. Try a JPEG or PNG.');
    await c.db(async (tx) => {
      const updated = await tx.update(transportAnimals).set({ photoUpdatedAt: new Date() }).where(eq(transportAnimals.id, animalId)).returning({ id: transportAnimals.id });
      if (updated.length === 0) throw notFound('Animal not found.');
      await tx
        .insert(animalPhotos)
        .values({ animalId, orgId: c.org.id, contentType, data })
        .onConflictDoUpdate({ target: animalPhotos.animalId, set: { contentType, data } });
    });
    return { ok: true };
  });

  app.delete('/animals/:animalId/photo', async (req) => {
    const c = orgCtx(req);
    requireManage(c);
    const { animalId } = parse(idParam, req.params);
    await c.db(async (tx) => {
      await tx.delete(animalPhotos).where(eq(animalPhotos.animalId, animalId));
      await tx.update(transportAnimals).set({ photoUpdatedAt: null }).where(eq(transportAnimals.id, animalId));
    });
    return { ok: true };
  });

  /** Only an animal that is still waiting can be taken off the list; the record of what was moved is kept. */
  app.delete('/animals/:animalId', async (req) => {
    const c = orgCtx(req);
    requireManage(c);
    const { animalId } = parse(idParam, req.params);
    await c.db(async (tx) => {
      const [found] = await tx.select({ id: transportAnimals.id }).from(transportAnimals).where(eq(transportAnimals.id, animalId));
      if (!found) throw notFound('Animal not found.');
      const gone = await tx.delete(transportAnimals).where(and(eq(transportAnimals.id, animalId), animalIsWaiting)).returning({ id: transportAnimals.id });
      if (gone.length === 0) throw badRequest('This animal is on a transport. Take it off the transport first; animals that have been moved stay on the list.');
    });
    return { ok: true };
  });
}
