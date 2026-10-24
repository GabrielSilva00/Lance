/** Leitura e upload quando o armazenamento é o disco local (dev). */
import { stat } from 'node:fs/promises';
import type { FastifyInstance } from 'fastify';
import { HttpError } from '../context.js';
import type { LocalStorage } from '../media/storage.js';
import { sendFile } from './sendFile.js';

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
    return sendFile(req, reply, file, {
      contentType: TYPES[ext] ?? 'application/octet-stream',
      cacheControl: 'public, max-age=3600',
      downloadName: (req.query as { dl?: string }).dl,
    });
  });
}
