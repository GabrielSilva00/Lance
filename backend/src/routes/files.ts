/** Leitura e upload quando o armazenamento é o disco local (dev). */
import { stat } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import type { FastifyInstance } from 'fastify';
import { HttpError } from '../context.js';
import type { LocalStorage } from '../media/storage.js';

const TYPES: Record<string, string> = { mp4: 'video/mp4', jpg: 'image/jpeg', png: 'image/png' };

export function registerLocalFiles(app: FastifyInstance, storage: LocalStorage) {
  app.addContentTypeParser(['video/mp4', 'application/octet-stream'], (_req, payload, done) => done(null, payload));

  app.put('/uploads/:token', async (req, reply) => {
    const key = storage.verifyUploadToken((req.params as { token: string }).token);
    if (!key) throw new HttpError(403, 'link de upload inválido ou expirado');
    const size = await storage.writeStream(key, req.body as NodeJS.ReadableStream);
    return reply.code(200).send({ key, size });
  });

  app.get('/files/*', async (req, reply) => {
    const key = (req.params as { '*': string })['*'];
    let file: string;
    try {
      file = storage.pathFor(key);
    } catch {
      throw new HttpError(400, 'chave inválida');
    }
    const info = await stat(file).catch(() => null);
    if (!info?.isFile()) throw new HttpError(404, 'arquivo não encontrado');

    const ext = key.split('.').pop() ?? '';
    reply.header('content-type', TYPES[ext] ?? 'application/octet-stream');
    reply.header('accept-ranges', 'bytes');
    reply.header('cache-control', 'public, max-age=3600');
    const dl = (req.query as { dl?: string }).dl;
    if (dl) reply.header('content-disposition', `attachment; filename="${dl.replace(/[^\w.-]/g, '_')}"`);

    // Range é necessário para o <video> no Safari/iOS.
    const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '');
    if (m) {
      const start = m[1] ? Number(m[1]) : Math.max(0, info.size - Number(m[2]));
      const end = m[1] && m[2] ? Math.min(Number(m[2]), info.size - 1) : info.size - 1;
      if (start > end || start >= info.size) return reply.code(416).header('content-range', `bytes */${info.size}`).send();
      reply.code(206).header('content-range', `bytes ${start}-${end}/${info.size}`).header('content-length', end - start + 1);
      return reply.send(createReadStream(file, { start, end }));
    }
    reply.header('content-length', info.size);
    return reply.send(createReadStream(file));
  });
}
