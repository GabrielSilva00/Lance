import { execFile } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';

const exec = promisify(execFile);

/**
 * Gera um HLS "de live" com PDT, como o servidor de mídia publicaria.
 * Segmentos de 1 s (GOP de 30 quadros a 30 fps).
 */
export async function makeHlsFixture(baseDir: string, streamPath: string, seconds = 40): Promise<string> {
  const dir = path.join(baseDir, streamPath);
  await mkdir(dir, { recursive: true });
  const playlist = path.join(dir, 'index.m3u8');
  await exec('ffmpeg', [
    '-hide_banner', '-loglevel', 'error', '-y',
    '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=30',
    '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000',
    '-t', String(seconds),
    '-c:v', 'libx264', '-preset', 'ultrafast', '-g', '30', '-keyint_min', '30', '-sc_threshold', '0',
    '-c:a', 'aac',
    '-f', 'hls', '-hls_time', '1', '-hls_list_size', '0',
    '-hls_flags', 'program_date_time+independent_segments',
    '-hls_playlist_type', 'vod',
    playlist,
  ]);
  return playlist;
}

/** Arquivo MP4 simples para simular o upload do buffer do aparelho. */
export async function makeMp4(file: string, seconds: number): Promise<void> {
  await exec('ffmpeg', [
    '-hide_banner', '-loglevel', 'error', '-y',
    '-f', 'lavfi', '-i', `testsrc2=size=640x360:rate=30`,
    '-t', String(seconds),
    '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p',
    file,
  ]);
}
