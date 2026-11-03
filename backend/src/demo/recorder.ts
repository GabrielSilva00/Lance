/**
 * Modo gravador da demonstração (/demo/gravar): a câmera do celular no
 * navegador com os controles do dono do canal sobre a imagem — CORTAR,
 * marcações, placar e cronômetro. É a mesma tela do app
 * (mobile/src/app/game/[id]/record.tsx), para testar sem instalar nada.
 *
 * O navegador desenha câmera + placar num canvas (o placar sai no vídeo,
 * como no app) e grava pedaços de 4 s, guardando só os últimos ~60 s.
 * No toque, envia os pedaços que cobrem a janela; o servidor junta, corta
 * os últimos N segundos e devolve o MP4 — o caminho "corte pelo aparelho".
 */
import multipart from '@fastify/multipart';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { HttpError } from '../context.js';
import { autoClipTitle, CLIP_TAGS, downloadFileName } from '../domain/titles.js';
import { newId } from '../domain/ids.js';
import { cutFromSegments, type MediaTools } from '../media/ffmpeg.js';
import { layout } from '../web/pages.js';

export interface RecorderOptions {
  assetsDir: string;
  workDir: string;
  tools: MediaTools;
}

/** O corpo inteiro precisa caber no limite de 4,5 MB da Vercel. */
const MAX_UPLOAD_BYTES = 4_400_000;
const MAX_SEGMENTS = 20;

const meta = z.object({
  seconds: z.union([z.literal(15), z.literal(30)]),
  startSec: z.number().min(0).max(60),
  durationSec: z.number().min(1).max(31),
  hasAudio: z.boolean(),
  tag: z.enum(CLIP_TAGS).nullable().optional(),
  homeName: z.string().trim().min(1).max(20),
  awayName: z.string().trim().min(1).max(20),
  home: z.number().int().min(0).max(999),
  away: z.number().int().min(0).max(999),
  period: z.number().int().min(1).max(20),
  minute: z.number().int().min(1).max(999).nullable(),
  showScore: z.boolean().default(true),
  showClock: z.boolean().default(true),
});

export function registerDemoRecorder(app: FastifyInstance, opts: RecorderOptions) {
  app.register(async (scope) => {
    await scope.register(multipart, {
      limits: { fileSize: MAX_UPLOAD_BYTES, files: MAX_SEGMENTS, fields: 2, fieldSize: 4096 },
    });

    scope.post('/demo/rec/clip', async (req, reply) => {
      const work = await mkdtemp(path.join(opts.workDir, 'demo-rec-'));
      try {
        let m: z.infer<typeof meta> | null = null;
        const files: Array<{ index: number; file: string }> = [];
        let total = 0;
        for await (const part of req.parts()) {
          if (part.type === 'field') {
            if (part.fieldname === 'meta') m = meta.parse(JSON.parse(String(part.value)));
            continue;
          }
          const idx = /^seg(\d{1,2})$/.exec(part.fieldname);
          if (!idx) throw new HttpError(400, 'campo inesperado');
          const buf = await part.toBuffer();
          total += buf.length;
          if (total > MAX_UPLOAD_BYTES) throw new HttpError(413, 'gravação grande demais');
          const file = path.join(work, `seg-${idx[1]!.padStart(2, '0')}`);
          await writeFile(file, buf);
          files.push({ index: Number(idx[1]), file });
        }
        if (!m) throw new HttpError(400, 'faltou meta');
        if (files.length === 0) throw new HttpError(400, 'nenhum pedaço de vídeo');
        files.sort((a, b) => a.index - b.index);

        const out = path.join(work, 'clip.mp4');
        await cutFromSegments(opts.tools, {
          inputs: files.map((f) => f.file),
          hasAudio: m.hasAudio,
          startSec: m.startSec,
          durationSec: Math.min(m.durationSec, m.seconds),
          output: out,
          watermarkImage: path.join(opts.assetsDir, 'watermark.png'),
          maxVideoKbps: 900,
        });
        const title = autoClipTitle({
          home: { name: m.homeName },
          away: { name: m.awayName },
          // o título segue o que aparece no vídeo
          score: m.showScore ? { home: m.home, away: m.away } : null,
          period: m.period,
          minute: m.showClock ? m.minute : null,
          tag: m.tag ?? null,
        });
        const body = await readFile(out);
        return reply
          .type('video/mp4')
          .header('cache-control', 'no-store')
          .header('x-clip-title', encodeURIComponent(title))
          .header('x-clip-filename', downloadFileName(title, newId().slice(0, 6)))
          .header('access-control-expose-headers', 'x-clip-title, x-clip-filename')
          .send(body);
      } finally {
        await rm(work, { recursive: true, force: true });
      }
    });
  });

  app.get('/demo/gravar', async (req, reply) => {
    const base = `${req.protocol}://${req.host}`;
    return reply
      .type('text/html; charset=utf-8')
      .header('cache-control', 'no-store')
      .header('permissions-policy', 'camera=(self), microphone=(self)')
      .send(layout({ title: 'Lance — gravar', description: 'Modo gravador: câmera, placar e botão CORTAR', url: `${base}/demo/gravar` }, BODY, SCRIPT));
  });
}

const BODY = `
<section id="start">
  <h1>Modo gravador</h1>
  <p class="muted">A tela de quem filma o jogo: câmera com o botão <b>CORTAR</b>, marcações e, se você quiser, placar e tempo por cima.</p>
  <span class="lbl">Formato do vídeo</span>
  <div class="opts">
    <label class="opt"><input type="radio" name="fmt" value="landscape" checked><b>▭ Deitado</b><small>jogo inteiro, YouTube</small></label>
    <label class="opt"><input type="radio" name="fmt" value="portrait"><b>▯ Em pé</b><small>Stories, Reels, TikTok</small></label>
  </div>
  <span class="lbl">O que aparece no vídeo</span>
  <label class="sw"><input type="checkbox" id="showScore" checked><span>Placar (times e gols)</span></label>
  <label class="sw"><input type="checkbox" id="showClock" checked><span>Tempo de jogo</span></label>
  <label class="lbl">Time da casa<input id="homeName" value="Tigres" maxlength="20"></label>
  <label class="lbl">Visitante<input id="awayName" value="Leões" maxlength="20"></label>
  <label class="lbl">Cada corte salva os últimos
    <select id="secs"><option value="30" selected>30 segundos</option><option value="15">15 segundos</option></select></label>
  <button class="btn" id="go">● Abrir câmera e gravar</button>
  <p id="err" class="muted"></p>
  <h2 id="clipsTitle" hidden>Cortes desta sessão</h2>
  <div id="clips" class="grid"></div>
  <a class="btn ghost" href="/demo">Ver a live de teste (visão do espectador)</a>
</section>

<section id="rec" hidden>
  <canvas id="cv"></canvas>
  <div class="top">
    <span class="badge red">● GRAVANDO <b id="elapsed">00:00</b></span>
    <span class="badge" id="buf">buffer 0 s</span>
    <button class="badge" id="gear" aria-label="O que aparece no vídeo">⚙</button>
    <button class="badge" id="stop">Encerrar</button>
  </div>
  <div class="gearbox" id="gearbox" hidden>
    <b>O que aparece no vídeo</b>
    <label class="sw"><input type="checkbox" id="liveScore"><span>Placar</span></label>
    <label class="sw"><input type="checkbox" id="liveClock"><span>Tempo de jogo</span></label>
  </div>
  <p id="toast" class="toast" hidden></p>
  <div class="bottom">
    <div class="panel">
      <div class="srow sb"><button class="mini" data-s="home" data-d="-1" aria-label="Tirar ponto da casa">−</button><span class="tn" id="hn"></span><b class="sc" id="hs">0</b><button class="plus" data-s="home" data-d="1" aria-label="Ponto para a casa">+</button></div>
      <div class="srow sb"><button class="mini" data-s="away" data-d="-1" aria-label="Tirar ponto do visitante">−</button><span class="tn" id="an"></span><b class="sc" id="as">0</b><button class="plus" data-s="away" data-d="1" aria-label="Ponto para o visitante">+</button></div>
      <div class="srow ck"><button class="mini wide" id="clock">▶ 00:00</button><button class="mini wide" id="period">1ºT ›</button></div>
    </div>
    <div class="cutbox">
      <button id="cut" class="cutbtn" aria-label="Salvar os últimos segundos">CORTAR<small id="cutsub">últimos 30 s</small></button>
      <div class="tags">
        <button class="mini tag" data-tag="gol">Gol</button><button class="mini tag" data-tag="defesa">Defesa</button>
        <button class="mini tag" data-tag="falta">Falta</button><button class="mini tag" data-tag="jogada">Jogada</button>
      </div>
    </div>
  </div>
  <div class="strip" id="strip"></div>
</section>

<section id="viewer" hidden>
  <video id="vv" controls playsinline></video>
  <h2 id="vt"></h2>
  <a class="btn" id="vdl" download>⬇ Baixar vídeo (MP4)</a>
  <button class="btn secondary" id="vshare" hidden>Compartilhar (WhatsApp, Instagram…)</button>
  <button class="btn ghost" id="vclose">Voltar</button>
</section>

<style>
[hidden]{display:none!important}
.lbl{display:block;color:var(--muted);margin:.8rem 0 .4rem;font-weight:700}
.opts{display:flex;gap:8px}
.opt{flex:1;display:flex;flex-direction:column;align-items:center;gap:2px;padding:14px 8px;border-radius:14px;border:1.5px solid var(--line);background:var(--card);cursor:pointer}
.opt input{position:absolute;opacity:0}.opt:has(input:checked){border-color:var(--accent);background:rgba(34,197,94,.12)}
.opt small{color:var(--muted)}
.sw{display:flex;align-items:center;gap:10px;min-height:52px;padding:0 14px;margin:6px 0;border-radius:14px;border:1px solid var(--line);background:var(--card);font-weight:700}
.sw input{width:22px;height:22px;accent-color:var(--accent)}
.gearbox{position:absolute!important;top:calc(env(safe-area-inset-top) + 56px);right:8px;z-index:3;background:rgba(10,13,18,.92);border:1px solid var(--line);border-radius:14px;padding:10px 12px;min-width:220px;color:#fff}
.gearbox .sw{background:transparent;margin:4px 0}
.lbl input,.lbl select{display:block;width:100%;min-height:52px;margin-top:4px;border-radius:12px;border:2px solid #2a3442;background:#0f141b;color:var(--fg);font-size:1.1rem;padding:0 12px}
button.btn{font:inherit;font-weight:800;cursor:pointer}
#rec{position:fixed;inset:0;background:#000;display:flex;flex-direction:column;z-index:5}
#cv{position:absolute;inset:0;width:100%;height:100%;object-fit:contain}
#rec>*:not(canvas){position:relative}
.top{display:flex;gap:6px;align-items:center;padding:calc(env(safe-area-inset-top) + 8px) 8px 8px}
.grow{flex:1}
.badge{background:rgba(0,0,0,.6);color:#fff;border:0;border-radius:8px;padding:8px 10px;font:inherit;font-weight:700;font-size:.9rem}
.badge.red{background:var(--live)}
#rec .toast{position:absolute;left:50%;top:40%;transform:translateX(-50%);z-index:2;text-align:center;margin:0;max-width:min(80%,460px);background:rgba(0,0,0,.75);color:#fff;border-radius:10px;padding:8px 10px;font-weight:600}
.bottom{margin-top:auto;display:flex;gap:8px;align-items:flex-end;padding:8px;flex-wrap:wrap}
.panel{flex:1 1 230px;max-width:340px;background:rgba(0,0,0,.65);border-radius:14px;padding:8px;display:flex;flex-direction:column;gap:6px}
.srow{display:flex;align-items:center;gap:6px}
.tn{flex:1;color:#fff;font-weight:700;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.sc{color:#fff;font-size:1.7rem;min-width:2ch;text-align:center}
.mini{min-height:44px;min-width:44px;border-radius:10px;border:2px solid #2a3442;background:rgba(0,0,0,.55);color:#fff;font:inherit;font-weight:800}
.mini.wide{flex:1}
.plus{min-height:52px;min-width:52px;border-radius:12px;border:0;background:var(--accent);color:var(--accent-fg,#04120a);font-size:1.6rem;font-weight:900}
.cutbox{flex:0 0 auto;display:flex;flex-direction:column;align-items:center;gap:8px;margin-left:auto}
.cutbtn{width:150px;height:150px;border-radius:50%;border:6px solid #fff;background:var(--live);color:#fff;font:inherit;font-size:1.6rem;font-weight:900;display:flex;flex-direction:column;align-items:center;justify-content:center}
.cutbtn small{font-size:.8rem}
.cutbtn:active{transform:scale(.94)}
.tags{display:grid;grid-template-columns:1fr 1fr;gap:6px;width:170px}
.strip{display:flex;gap:6px;overflow-x:auto;padding:0 8px calc(env(safe-area-inset-bottom) + 8px);min-height:52px}
.chip{flex:0 0 auto;border:2px solid #2a3442;background:rgba(0,0,0,.75);color:#fff;border-radius:10px;padding:0 10px;min-height:44px;font:inherit;font-weight:600}
.chip.ok{border-color:var(--accent)}.chip.bad{border-color:var(--live)}
#viewer video{margin-bottom:.5rem}
@media (orientation:landscape){.bottom{flex-wrap:nowrap}.panel{max-width:300px}}
@media (orientation:portrait){#rec .toast{top:16%}}
@media (max-height:520px){
  .top{order:0}.strip{order:1;padding-bottom:0;min-height:0}.bottom{order:3;padding-bottom:calc(env(safe-area-inset-bottom) + 6px)}
  .cutbtn{width:118px;height:118px;font-size:1.3rem;border-width:5px}
  .plus{min-height:44px;min-width:44px;font-size:1.3rem}.mini{min-height:40px;min-width:40px}
  .sc{font-size:1.35rem}.panel{gap:4px;padding:6px}.srow{gap:4px}
  .tags{width:150px;gap:4px}.cutbox{gap:6px}
}
</style>`;

const SCRIPT = `<script>
(() => {
const $ = (id) => document.getElementById(id);
const SEG_MS = 4000, KEEP_MS = 70000;
const S = { home: 0, away: 0, period: 1, run: false, el: 0, at: 0, showScore: true, showClock: true, portrait: false };
const clockMs = () => S.run ? S.el + (Date.now() - S.at) : S.el;
const fmt = (ms) => { const t = Math.floor(ms / 1000); return String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0'); };
let names = { home: 'Tigres', away: 'Leões' };
let video, stream, recStream, mime = '', cur = null, segs = [], startedAt = 0, raf = 0, ticker = 0, wake = null, hasAudio = false;
const clips = [];

function pickMime() {
  if (!window.MediaRecorder) return null;
  for (const m of ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp8,opus', 'video/webm;codecs=vp8', 'video/webm'])
    if (MediaRecorder.isTypeSupported(m)) return m;
  return '';
}

function renderScore() {
  $('hn').textContent = names.home; $('an').textContent = names.away;
  $('hs').textContent = S.home; $('as').textContent = S.away;
  $('clock').textContent = (S.run ? '⏸ ' : '▶ ') + fmt(clockMs());
  $('period').textContent = S.period + 'ºT ›';
}

// Desenha câmera + placar no canvas: o placar fica gravado no vídeo.
function draw() {
  const cv = $('cv'), ctx = cv.getContext('2d');
  const vw = video.videoWidth || cv.width, vh = video.videoHeight || cv.height;
  const scale = Math.max(cv.width / vw, cv.height / vh);
  const w = vw * scale, h = vh * scale;
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.drawImage(video, (cv.width - w) / 2, (cv.height - h) / 2, w, h);
  // Só o que quem grava ligou: placar, tempo, os dois ou nada.
  if (!S.showScore && !S.showClock) { raf = requestAnimationFrame(draw); return; }
  let fs = Math.round(Math.max(cv.width, cv.height) / 30);
  const ab = (s) => (s.length > 10 ? s.slice(0, 9) + '.' : s);
  const parts = [];
  if (S.showScore) parts.push(ab(names.home) + ' ' + S.home + ' x ' + S.away + ' ' + ab(names.away));
  if (S.showClock) parts.push(S.period + 'ºT ' + fmt(clockMs()));
  const txt = parts.join('  ');
  ctx.font = 'bold ' + fs + 'px system-ui, sans-serif';
  let tw = ctx.measureText(txt).width;
  if (tw + fs * 2.2 > cv.width * 0.92) { fs = Math.floor(fs * (cv.width * 0.92) / (tw + fs * 2.2)); ctx.font = 'bold ' + fs + 'px system-ui, sans-serif'; tw = ctx.measureText(txt).width; }
  // canto superior direito: o canto esquerdo fica com os controles da tela
  const x = cv.width - tw - fs * 1.6;
  ctx.fillStyle = 'rgba(0,0,0,.65)'; ctx.fillRect(x - fs * .5, fs * .6, tw + fs, fs * 1.7);
  ctx.fillStyle = '#fff'; ctx.textBaseline = 'middle'; ctx.fillText(txt, x, fs * 1.45);
  raf = requestAnimationFrame(draw);
}

function applyDisplay() {
  document.querySelectorAll('.sb').forEach((e) => (e.hidden = !S.showScore));
  document.querySelectorAll('.ck').forEach((e) => (e.hidden = !S.showClock));
  document.querySelector('.panel').hidden = !S.showScore && !S.showClock;
  $('liveScore').checked = S.showScore; $('liveClock').checked = S.showClock;
}

function startSegment() {
  const chunks = [];
  const opts = { videoBitsPerSecond: 600000, audioBitsPerSecond: 48000 };
  if (mime) opts.mimeType = mime;
  const r = new MediaRecorder(recStream, opts);
  const seg = { start: Date.now(), end: 0, blob: null };
  seg.finished = new Promise((res) => (seg.done = res));
  r.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
  r.onstop = () => { seg.end = Date.now(); seg.blob = new Blob(chunks, { type: r.mimeType || mime || 'video/webm' }); seg.done(); };
  r.start();
  const c = { r, seg, timer: setTimeout(() => rotate(), SEG_MS) };
  cur = c; segs.push(seg);
  const cutoff = Date.now() - KEEP_MS;
  segs = segs.filter((s) => !s.end || s.end > cutoff);
}

// Fecha o pedaço atual e já começa o próximo (sem buraco na gravação).
function rotate() {
  const old = cur; if (!old) return Promise.resolve();
  clearTimeout(old.timer);
  startSegment();
  old.r.stop();
  return old.seg.finished;
}

async function start() {
  $('err').textContent = '';
  names = { home: $('homeName').value.trim() || 'Casa', away: $('awayName').value.trim() || 'Visitante' };
  S.showScore = $('showScore').checked; S.showClock = $('showClock').checked;
  S.portrait = document.querySelector('input[name=fmt]:checked').value === 'portrait';
  applyDisplay();
  $('cutsub').textContent = 'últimos ' + $('secs').value + ' s';
  mime = pickMime();
  if (mime === null || !navigator.mediaDevices) { $('err').textContent = 'Este navegador não grava vídeo. Use o Chrome (Android) ou o Safari (iPhone).'; return; }
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } }, audio: true })
      .catch(() => navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false }));
  } catch (e) { $('err').textContent = 'Sem acesso à câmera: ' + e.message; return; }
  video = document.createElement('video'); video.muted = true; video.playsInline = true; video.srcObject = stream;
  await video.play();
  const cv = $('cv');
  // O formato é o escolhido por quem grava (não o da câmera).
  const land = !S.portrait;
  cv.width = land ? 640 : 360; cv.height = land ? 360 : 640;
  $('start').hidden = true; $('rec').hidden = false;
  draw();
  const canvasStream = cv.captureStream ? cv.captureStream(30) : null;
  hasAudio = stream.getAudioTracks().length > 0;
  recStream = new MediaStream([...(canvasStream ? canvasStream.getVideoTracks() : stream.getVideoTracks()), ...stream.getAudioTracks()]);
  startedAt = Date.now(); segs = []; startSegment();
  ticker = setInterval(() => {
    $('elapsed').textContent = fmt(Date.now() - startedAt);
    const done = segs.filter((s) => s.blob); const ms = done.reduce((n, s) => n + (s.end - s.start), 0);
    $('buf').textContent = 'buffer ' + Math.round(ms / 1000) + ' s';
    renderScore();
  }, 500);
  try { wake = await navigator.wakeLock?.request('screen'); } catch (e) {}
  renderScore();
}

function stop() {
  clearInterval(ticker); cancelAnimationFrame(raf);
  if (cur) { clearTimeout(cur.timer); try { cur.r.stop(); } catch (e) {} cur = null; }
  stream?.getTracks().forEach((t) => t.stop());
  wake?.release?.(); wake = null;
  $('rec').hidden = true; $('start').hidden = false;
  renderClips();
}

function toast(msg) { const t = $('toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => (t.hidden = true), 3500); }

async function cut(tag) {
  const tapAt = Date.now();
  const seconds = Number($('secs').value);
  const minute = clockMs() > 0 || S.run ? Math.floor(clockMs() / 60000) + 1 : null;
  const snap = { home: S.home, away: S.away, period: S.period, minute };
  const item = { id: tapAt, state: 'salvando', title: 'salvando corte…' };
  clips.unshift(item); renderStrip();
  try {
    await rotate();
    const from = tapAt - seconds * 1000;
    const chosen = segs.filter((s) => s.blob && s.end > from && s.start < tapAt);
    if (!chosen.length) throw new Error('ainda não há gravação suficiente');
    const winStart = Math.max(from, chosen[0].start);
    const fd = new FormData();
    fd.append('meta', JSON.stringify({ seconds, startSec: (winStart - chosen[0].start) / 1000, durationSec: Math.min(seconds, (tapAt - winStart) / 1000),
      hasAudio, tag: tag || null, homeName: names.home, awayName: names.away, showScore: S.showScore, showClock: S.showClock, ...snap }));
    chosen.forEach((s, i) => fd.append('seg' + i, s.blob, 'seg' + i + (s.blob.type.includes('mp4') ? '.mp4' : '.webm')));
    item.state = 'enviando'; renderStrip();
    const r = await fetch('/demo/rec/clip', { method: 'POST', body: fd });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || ('erro ' + r.status));
    const blob = await r.blob();
    Object.assign(item, { state: 'pronto', blob, url: URL.createObjectURL(blob), ms: Date.now() - tapAt,
      title: decodeURIComponent(r.headers.get('x-clip-title') || 'Corte'), file: r.headers.get('x-clip-filename') || 'lance.mp4' });
    toast('✓ ' + item.title + ' — pronto em ' + (item.ms / 1000).toFixed(1).replace('.', ',') + ' s');
  } catch (e) {
    Object.assign(item, { state: 'erro', title: 'Falhou: ' + e.message });
    toast(item.title);
  }
  renderStrip();
}

function renderStrip() {
  $('strip').innerHTML = '';
  for (const c of clips) {
    const b = document.createElement('button');
    b.className = 'chip' + (c.state === 'pronto' ? ' ok' : c.state === 'erro' ? ' bad' : '');
    b.textContent = (c.state === 'pronto' ? '✓ ' : c.state === 'erro' ? '✕ ' : '… ') + c.title;
    b.disabled = c.state !== 'pronto';
    b.onclick = () => openClip(c);
    $('strip').appendChild(b);
  }
}

function renderClips() {
  const ready = clips.filter((c) => c.state === 'pronto');
  $('clipsTitle').hidden = !ready.length;
  $('clips').innerHTML = '';
  for (const c of ready) {
    const a = document.createElement('a'); a.className = 'clip'; a.href = '#';
    const v = document.createElement('video'); v.src = c.url + '#t=1'; v.muted = true; v.playsInline = true; v.preload = 'metadata';
    v.style.cssText = 'aspect-ratio:16/9;border-radius:10px;background:#000';
    const s = document.createElement('span'); s.textContent = c.title;
    a.append(v, s); a.onclick = (e) => { e.preventDefault(); openClip(c); };
    $('clips').appendChild(a);
  }
}

let returnTo = 'start';
function openClip(c) {
  returnTo = $('rec').hidden ? 'start' : 'rec';
  $('vv').src = c.url; $('vt').textContent = c.title;
  $('vdl').href = c.url; $('vdl').download = c.file;
  const file = new File([c.blob], c.file, { type: 'video/mp4' });
  const canShare = navigator.canShare && navigator.canShare({ files: [file] });
  $('vshare').hidden = !canShare;
  $('vshare').onclick = () => navigator.share({ files: [file], title: c.title }).catch(() => {});
  // Continua gravando por baixo: a sessão não para ao ver um corte.
  $('rec').style.visibility = 'hidden'; $('start').hidden = true; $('viewer').hidden = false;
}
$('vclose').onclick = () => {
  $('vv').pause(); $('viewer').hidden = true; $('rec').style.visibility = '';
  if (returnTo === 'start') $('start').hidden = false;
};

document.querySelectorAll('[data-s]').forEach((b) => (b.onclick = () => { const k = b.dataset.s; S[k] = Math.max(0, S[k] + Number(b.dataset.d)); renderScore(); }));
$('clock').onclick = () => { S.el = clockMs(); S.at = Date.now(); S.run = !S.run; renderScore(); };
$('period').onclick = () => { S.period++; S.run = false; S.el = 0; renderScore(); };
$('cut').onclick = () => cut();
document.querySelectorAll('.tag').forEach((b) => (b.onclick = () => cut(b.dataset.tag)));
$('go').onclick = start;
$('gear').onclick = () => ($('gearbox').hidden = !$('gearbox').hidden);
$('liveScore').onchange = (e) => { S.showScore = e.target.checked; applyDisplay(); };
$('liveClock').onchange = (e) => { S.showClock = e.target.checked; applyDisplay(); };
$('stop').onclick = stop;
document.addEventListener('visibilitychange', async () => { if (!document.hidden && !$('rec').hidden) { try { wake = await navigator.wakeLock?.request('screen'); } catch (e) {} } });
})();
</script>`;
