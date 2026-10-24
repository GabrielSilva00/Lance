import { createHmac } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { copyFile, mkdir, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { GetObjectCommand, PutObjectCommand, DeleteObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import type { Config } from '../config.js';
import { safeEqual } from '../domain/ids.js';

export interface PresignedUpload {
  url: string;
  method: 'PUT';
  headers: Record<string, string>;
  expiresAt: number;
}

export interface ObjectStorage {
  putFile(key: string, filePath: string, contentType: string): Promise<void>;
  downloadTo(key: string, destPath: string): Promise<void>;
  remove(key: string): Promise<void>;
  /** URL de leitura; com downloadName força "Salvar como". */
  readUrl(key: string, opts?: { downloadName?: string; expiresSec?: number }): Promise<string>;
  presignUpload(key: string, contentType: string, expiresSec?: number): Promise<PresignedUpload>;
}

/** Disco local, servido pela própria API (dev e instalações pequenas). */
export class LocalStorage implements ObjectStorage {
  constructor(
    readonly dir: string,
    private baseUrl: string,
    private secret: string,
  ) {}

  pathFor(key: string): string {
    const p = path.resolve(this.dir, key);
    if (!p.startsWith(path.resolve(this.dir) + path.sep)) throw new Error('chave inválida');
    return p;
  }

  async putFile(key: string, filePath: string) {
    const dest = this.pathFor(key);
    await mkdir(path.dirname(dest), { recursive: true });
    await copyFile(filePath, dest);
  }

  async writeStream(key: string, body: NodeJS.ReadableStream) {
    const dest = this.pathFor(key);
    await mkdir(path.dirname(dest), { recursive: true });
    await pipeline(body, createWriteStream(dest));
    return (await stat(dest)).size;
  }

  async downloadTo(key: string, destPath: string) {
    await copyFile(this.pathFor(key), destPath);
  }

  async remove(key: string) {
    await rm(this.pathFor(key), { force: true });
  }

  async readUrl(key: string, opts: { downloadName?: string } = {}) {
    const q = opts.downloadName ? `?dl=${encodeURIComponent(opts.downloadName)}` : '';
    return `${this.baseUrl}/files/${key}${q}`;
  }

  async presignUpload(key: string, contentType: string, expiresSec = 900) {
    const expiresAt = Date.now() + expiresSec * 1000;
    return {
      url: `${this.baseUrl}/uploads/${this.signUploadToken(key, expiresAt)}`,
      method: 'PUT' as const,
      headers: { 'content-type': contentType },
      expiresAt,
    };
  }

  signUploadToken(key: string, expiresAt: number): string {
    const body = Buffer.from(JSON.stringify({ k: key, e: expiresAt })).toString('base64url');
    const sig = createHmac('sha256', this.secret).update(`upload.${body}`).digest('base64url');
    return `${body}.${sig}`;
  }

  verifyUploadToken(token: string): string | null {
    const [body, sig] = token.split('.');
    if (!body || !sig) return null;
    const expected = createHmac('sha256', this.secret).update(`upload.${body}`).digest('base64url');
    if (!safeEqual(sig, expected)) return null;
    const { k, e } = JSON.parse(Buffer.from(body, 'base64url').toString()) as { k: string; e: number };
    return e > Date.now() ? k : null;
  }

  openRead(key: string) {
    return createReadStream(this.pathFor(key));
  }
}

/** Qualquer S3 compatível (AWS, Cloudflare R2, MinIO, Backblaze). */
export class S3Storage implements ObjectStorage {
  private client: S3Client;
  /** URLs assinadas precisam do host público (CDN/MinIO exposto), não do interno. */
  private signer: S3Client;
  constructor(
    private bucket: string,
    opts: { region: string; endpoint?: string; publicEndpoint?: string; forcePathStyle: boolean },
  ) {
    this.client = new S3Client({ region: opts.region, endpoint: opts.endpoint, forcePathStyle: opts.forcePathStyle });
    this.signer = opts.publicEndpoint
      ? new S3Client({ region: opts.region, endpoint: opts.publicEndpoint, forcePathStyle: opts.forcePathStyle })
      : this.client;
  }

  async putFile(key: string, filePath: string, contentType: string) {
    const { size } = await stat(filePath);
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: createReadStream(filePath),
        ContentLength: size,
        ContentType: contentType,
        CacheControl: 'public, max-age=31536000, immutable',
      }),
    );
  }

  async downloadTo(key: string, destPath: string) {
    const r = await this.client.send(new GetObjectCommand({ Bucket: this.bucket, Key: key }));
    if (!r.Body) throw new Error(`objeto vazio: ${key}`);
    await pipeline(r.Body as Readable, createWriteStream(destPath));
  }

  async remove(key: string) {
    await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
  }

  async readUrl(key: string, opts: { downloadName?: string; expiresSec?: number } = {}) {
    return getSignedUrl(
      this.signer,
      new GetObjectCommand({
        Bucket: this.bucket,
        Key: key,
        ResponseContentDisposition: opts.downloadName ? `attachment; filename="${opts.downloadName}"` : undefined,
      }),
      { expiresIn: opts.expiresSec ?? 3600 },
    );
  }

  async presignUpload(key: string, contentType: string, expiresSec = 900) {
    const url = await getSignedUrl(
      this.signer,
      new PutObjectCommand({ Bucket: this.bucket, Key: key, ContentType: contentType }),
      { expiresIn: expiresSec },
    );
    return { url, method: 'PUT' as const, headers: { 'content-type': contentType }, expiresAt: Date.now() + expiresSec * 1000 };
  }
}

export function createStorage(cfg: Config): ObjectStorage {
  if (cfg.storage.kind === 's3') return new S3Storage(cfg.storage.bucket, cfg.storage);
  return new LocalStorage(path.resolve(cfg.storage.dir), cfg.publicBaseUrl, cfg.authSecret);
}
