import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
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

/**
 * FFmpeg do sistema se existir; senão o ffmpeg-static instalado pelo npm
 * (útil no Windows, onde quase nunca há ffmpeg no PATH).
 */
export function resolveFfmpeg(configured: string): string {
  if (configured !== 'ffmpeg') return configured;
  if (spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' }).status === 0) return 'ffmpeg';
  try {
    const bundled = createRequire(import.meta.url)('ffmpeg-static') as string | null;
    if (bundled) return bundled;
  } catch {
    // ffmpeg-static não instalado
  }
  return 'ffmpeg';
}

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

function run(bin: string, args: string[], opts: { stderr?: boolean } = {}): Promise<string> {
  return new Promise((resolve, reject) => {
    const p = spawn(bin, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (err += d));
    p.on('error', reject);
    p.on('close', (code) =>
      code === 0 ? resolve(opts.stderr ? err : out) : reject(new Error(`${path.basename(bin)} saiu com ${code}: ${err.slice(-800)}`)),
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
  /** PNG de marca d'água (overlay), alternativa ao drawtext. */
  watermarkImage?: string | null;
  vertical?: boolean;
  /** Teto de bitrate de vídeo (kbps), para limitar o tamanho do arquivo. */
  maxVideoKbps?: number;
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
  const video = o.watermarkImage
    ? ['-filter_complex', `[0:v]${filters.join(',')}[base];[base][1:v]overlay=W-w-20:H-h-20[v]`, '-map', '[v]']
    : ['-vf', filters.join(','), '-map', '0:v:0'];
  return [
    '-hide_banner',
    '-loglevel', 'error',
    '-y',
    '-ss', o.offsetSec.toFixed(3),
    '-i', o.input,
    ...(o.watermarkImage ? ['-i', o.watermarkImage] : []),
    '-t', o.durationSec.toFixed(3),
    ...video,
    '-map', '0:a:0?',
    '-c:v', 'libx264',
    '-preset', 'veryfast',
    '-crf', '23',
    ...(o.maxVideoKbps ? ['-maxrate', `${o.maxVideoKbps}k`, '-bufsize', `${o.maxVideoKbps * 2}k`] : []),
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
    // Sem fonte (ou sem drawtext no build) a marca falha; o corte sem marca é melhor que nenhum.
    if (!o.watermarkText && !o.watermarkImage) throw e;
    await run(tools.ffmpegPath, buildCutArgs({ ...o, watermarkText: null, watermarkImage: null }));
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
  try {
    const out = await run(tools.ffprobePath, [
      '-v', 'error',
      '-show_entries', 'format=duration',
      '-of', 'default=noprint_wrappers=1:nokey=1',
      file,
    ]);
    return Number.parseFloat(out.trim());
  } catch (e) {
    // Sem ffprobe (ex.: ffmpeg-static na Vercel): lê "Duration:" do próprio ffmpeg.
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
    const log = await run(tools.ffmpegPath, ['-hide_banner', '-i', file, '-map', '0', '-c', 'copy', '-f', 'null', '-'], { stderr: true });
    const m = /Duration: (\d+):(\d+):(\d+(?:\.\d+)?)/.exec(log);
    if (!m) throw new Error('não foi possível ler a duração');
    return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
  }
}

export interface SegmentsCutOptions {
  /** Pedaços gravados em sequência (ex.: MediaRecorder reiniciado a cada 4 s). */
  inputs: string[];
  hasAudio: boolean;
  /** Onde a janela começa dentro da sequência concatenada (s). */
  startSec: number;
  durationSec: number;
  output: string;
  watermarkImage?: string | null;
  maxVideoKbps?: number;
}

/** Concatena (re-codificando) e corta a janela em uma única passada do FFmpeg. */
export function buildSegmentsCutArgs(o: SegmentsCutOptions): string[] {
  const n = o.inputs.length;
  const s = o.startSec.toFixed(3);
  const d = o.durationSec.toFixed(3);
  const streams = o.inputs.map((_, i) => (o.hasAudio ? `[${i}:v:0][${i}:a:0]` : `[${i}:v:0]`)).join('');
  const graph = [
    `${streams}concat=n=${n}:v=1:a=${o.hasAudio ? 1 : 0}[cv]${o.hasAudio ? '[ca]' : ''}`,
    `[cv]trim=start=${s}:duration=${d},setpts=PTS-STARTPTS,scale='min(1280,iw)':-2,fps=30${o.watermarkImage ? '[tv]' : '[v]'}`,
  ];
  if (o.watermarkImage) graph.push(`[tv][${n}:v]overlay=W-w-20:H-h-20[v]`);
  if (o.hasAudio) graph.push(`[ca]atrim=start=${s}:duration=${d},asetpts=PTS-STARTPTS[a]`);
  return [
    '-hide_banner', '-loglevel', 'error', '-y',
    ...o.inputs.flatMap((i) => ['-i', i]),
    ...(o.watermarkImage ? ['-i', o.watermarkImage] : []),
    '-filter_complex', graph.join(';'),
    '-map', '[v]',
    ...(o.hasAudio ? ['-map', '[a]'] : []),
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23',
    ...(o.maxVideoKbps ? ['-maxrate', `${o.maxVideoKbps}k`, '-bufsize', `${o.maxVideoKbps * 2}k`] : []),
    '-pix_fmt', 'yuv420p',
    ...(o.hasAudio ? ['-c:a', 'aac', '-b:a', '96k'] : []),
    '-movflags', '+faststart',
    o.output,
  ];
}

export async function cutFromSegments(tools: MediaTools, o: SegmentsCutOptions): Promise<void> {
  try {
    await run(tools.ffmpegPath, buildSegmentsCutArgs(o));
  } catch (e) {
    // Algum pedaço sem áudio (microfone negado no meio) quebra o concat com a=1.
    if (!o.hasAudio) throw e;
    await run(tools.ffmpegPath, buildSegmentsCutArgs({ ...o, hasAudio: false }));
  }
}

/** PNG de "PRÉVIA · LANCE" em diagonal, esticado sobre o vídeo inteiro. */
export const PREVIEW_WATERMARK = path.resolve(import.meta.dirname, '../../assets/preview-watermark.png');

/**
 * Prévia de um corte à venda: 360p, borrada e com marca d'água cobrindo a
 * tela toda. Dá para ver o lance, mas não serve para repostar.
 */
export function buildPreviewArgs(input: string, output: string, watermark = PREVIEW_WATERMARK): string[] {
  return [
    '-hide_banner', '-loglevel', 'error', '-y',
    '-i', input,
    '-loop', '1', '-i', watermark,
    '-filter_complex',
    "[0:v]scale='if(gt(iw,ih),-2,360)':'if(gt(iw,ih),360,-2)',boxblur=3:1[b];[1:v][b]scale2ref[wm][base];[base][wm]overlay=0:0:shortest=1[v]",
    '-map', '[v]',
    '-map', '0:a:0?',
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '30',
    '-pix_fmt', 'yuv420p',
    '-c:a', 'aac', '-b:a', '64k',
    '-movflags', '+faststart',
    output,
  ];
}

export async function makePreview(tools: MediaTools, input: string, output: string): Promise<void> {
  await run(tools.ffmpegPath, buildPreviewArgs(input, output));
}
