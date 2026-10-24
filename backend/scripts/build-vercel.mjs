// Monta .vercel/output (Build Output API v3) na raiz do repositório:
// uma única função Node com o código empacotado, o ffmpeg-static e a live
// de demonstração. Rodado pela Vercel via vercel.json.
import { build } from 'esbuild';
import { chmodSync, cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);
const backend = path.resolve(import.meta.dirname, '..');
const out = path.resolve(backend, '..', '.vercel', 'output');
const fn = path.join(out, 'functions', 'index.func');

rmSync(out, { recursive: true, force: true });
mkdirSync(path.join(fn, 'bin'), { recursive: true });

await build({
  entryPoints: [path.join(backend, 'src', 'vercel.ts')],
  outfile: path.join(fn, 'index.mjs'),
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  // dependências CommonJS empacotadas em ESM precisam de require()
  banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
  logLevel: 'info',
});

const ffmpeg = require('ffmpeg-static');
cpSync(ffmpeg, path.join(fn, 'bin', 'ffmpeg'));
chmodSync(path.join(fn, 'bin', 'ffmpeg'), 0o755);
cpSync(path.join(backend, 'demo-assets'), path.join(fn, 'demo-assets'), { recursive: true });

writeFileSync(
  path.join(fn, '.vc-config.json'),
  JSON.stringify({ runtime: 'nodejs22.x', handler: 'index.mjs', launcherType: 'Nodejs', shouldAddHelpers: false, maxDuration: 60, memory: 2048 }, null, 2),
);
writeFileSync(path.join(fn, 'package.json'), JSON.stringify({ type: 'module' }));
writeFileSync(
  path.join(out, 'config.json'),
  JSON.stringify({ version: 3, routes: [{ src: '/(.*)', dest: '/index' }] }, null, 2),
);
console.log(`ok: ${path.relative(process.cwd(), out)}`);
