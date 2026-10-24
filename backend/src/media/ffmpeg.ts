import { spawn } from 'node:child_process';
import { createWriteStream } from 'node:fs';
import { appendFile, copyFile, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

export interface MediaTools {
  ffmpegPath: string;
  ffprobePath: string;
}

function isRemote(uri: string): boolean {
  return /^https?:\/\//i.test(uri);
}

export type Headers = Record<string, string>;

export async function fetchText(uri: string, headers: Headers = {}): Promise<string> {
  if (!isRemote(uri)) return readFile(uri, 'utf8');
  const r = await fetch(uri, { cache: 'no-store', headers });
  if (!r.ok) throw new Error(`GET ${uri} -> ${r.status}`);
  return r.text();
}

export async function fetchToFile(uri: string, dest: string, headers: Headers = {}): Promise<void> {
  if (!isRemote(uri)) return copyFile(uri, dest);
  const r = await fetch(uri, { headers });
  if (!r.ok || !r.body) throw new Error(`GET ${uri} -> ${r.status}`);
  await pipeline(Readable.fromWeb(r.body as never), createWriteStream(dest));
}

function run(bin: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    const p = spawn(bin, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (err += d));
    p.on('error', reject);
    p.on('close', (code) =>
      code === 0 ? resolve(out) : reject(new Error(`${path.basename(bin)} saiu com ${code}: ${err.slice(-800)}`)),
    );
  });
}

/**
 * Junta init + segmentos em um único arquivo. Concatenação binária funciona
 * para MPEG-TS e para fMP4 (init seguido de fragmentos).
 */
export async function assembleSegments(
  uris: string[],
  initUri: string | null,
  workDir: string,
  headers: Headers = {},
): Promise<string> {
  const out = path.join(workDir, initUri ? 'joined.mp4' : 'joined.ts');
  await writeFile(out, '');
  const parts = initUri ? [initUri, ...uris] : uris;
  // Baixa em paralelo (segmentos de 1–2 s são pequenos) e concatena em ordem.
  const files = await Promise.all(
    parts.map(async (u, i) => {
      const f = path.join(workDir, `part-${String(i).padStart(4, '0')}`);
      await fetchToFile(u, f, headers);
      return f;
    }),
  );
  for (const f of files) await appendFile(out, await readFile(f));
  return out;
}

export interface CutOptions {
  input: string;
  output: string;
  offsetSec: number;
  durationSec: number;
  /** Texto da marca d'água (ex.: "lance.app/@canal"); null = sem marca. */
  watermarkText?: string | null;
  fontFile?: string | null;
  vertical?: boolean;
}

function escapeDrawtext(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/:/g, '\\:').replace(/'/g, "\u2019").replace(/%/g, '\\%');
}

export function buildCutArgs(o: CutOptions): string[] {
  const filters: string[] = [];
  if (o.vertical) filters.push('crop=ih*9/16:ih', 'scale=720:1280');
  else filters.push("scale='min(1920,iw)':-2");
  if (o.watermarkText) {
    const font = o.fontFile ? `fontfile='${o.fontFile}':` : '';
    filters.push(
      `drawtext=${font}text='${escapeDrawtext(o.watermarkText)}':fontcolor=white@0.85:fontsize=h/28:` +
        'box=1:boxcolor=black@0.35:boxborderw=8:x=w-tw-24:y=h-th-24',
    );
  }
  return [
    '-hide_banner',
    '-loglevel', 'error',
    '-y',
    '-ss', o.offsetSec.toFixed(3),
    '-i', o.input,
    '-t', o.durationSec.toFixed(3),
    '-map', '0:v:0',
    '-map', '0:a:0?',
    '-vf', filters.join(','),
    '-c:v', 'libx264',
    '-preset', 'veryfast',
    '-crf', '23',
    '-pix_fmt', 'yuv420p',
    '-c:a', 'aac',
    '-b:a', '128k',
    '-movflags', '+faststart',
    o.output,
  ];
}

export async function cutClip(tools: MediaTools, o: CutOptions): Promise<void> {
  try {
    await run(tools.ffmpegPath, buildCutArgs(o));
  } catch (e) {
    // Sem fonte disponível o drawtext falha; o corte sem marca é melhor que nenhum.
    if (!o.watermarkText) throw e;
    await run(tools.ffmpegPath, buildCutArgs({ ...o, watermarkText: null }));
  }
}

export async function makeThumbnail(tools: MediaTools, input: string, output: string, atSec: number): Promise<void> {
  await run(tools.ffmpegPath, [
    '-hide_banner', '-loglevel', 'error', '-y',
    '-ss', Math.max(0, atSec).toFixed(3),
    '-i', input,
    '-frames:v', '1',
    '-vf', "scale='min(640,iw)':-2",
    '-q:v', '4',
    output,
  ]);
}

export async function probeDurationSec(tools: MediaTools, file: string): Promise<number> {
  const out = await run(tools.ffprobePath, [
    '-v', 'error',
    '-show_entries', 'format=duration',
    '-of', 'default=noprint_wrappers=1:nokey=1',
    file,
  ]);
  return Number.parseFloat(out.trim());
}
