import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import type { FastifyReply, FastifyRequest } from 'fastify';

/** Envia um arquivo com suporte a Range (o <video> do Safari/iOS exige). */
export async function sendFile(
  req: FastifyRequest,
  reply: FastifyReply,
  file: string,
  opts: { contentType: string; cacheControl: string; downloadName?: string },
) {
  const info = await stat(file);
  reply.header('content-type', opts.contentType);
  reply.header('accept-ranges', 'bytes');
  reply.header('cache-control', opts.cacheControl);
  if (opts.downloadName) reply.header('content-disposition', `attachment; filename="${opts.downloadName.replace(/[^\w.-]/g, '_')}"`);

  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '');
  if (m && (m[1] || m[2])) {
    const start = m[1] ? Number(m[1]) : Math.max(0, info.size - Number(m[2]));
    const end = m[1] && m[2] ? Math.min(Number(m[2]), info.size - 1) : info.size - 1;
    if (start > end || start >= info.size) return reply.code(416).header('content-range', `bytes */${info.size}`).send();
    reply.code(206).header('content-range', `bytes ${start}-${end}/${info.size}`).header('content-length', end - start + 1);
    return reply.send(createReadStream(file, { start, end }));
  }
  reply.header('content-length', info.size);
  return reply.send(createReadStream(file));
}
