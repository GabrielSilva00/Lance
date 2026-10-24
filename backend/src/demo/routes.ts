/**
 * Modo demonstração: uma live de teste sempre no ar e o botão CORTAR na
 * página do espectador. Não usa banco nem armazenamento: o corte é
 * descrito por um token assinado (janela de tempo + título) e o MP4 é
 * gerado sob demanda, com o mesmo pipeline do worker (playlist com PDT →
 * seleção de segmentos → concatenação → FFmpeg), e fica em cache na CDN.
 */
import { createHash, createHmac } from 'node:crypto';
import { mkdir, mkdtemp, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { HttpError } from '../context.js';
import { computeClipWindow } from '../domain/clipWindow.js';
import { parseMediaPlaylist, selectSegments } from '../domain/hls.js';
import { safeEqual } from '../domain/ids.js';
import { autoClipTitle, CLIP_TAGS, downloadFileName, type ClipTag } from '../domain/titles.js';
import { assembleSegments, cutClip, makeThumbnail, probeDurationSec, type MediaTools } from '../media/ffmpeg.js';
import { sendFile } from '../routes/sendFile.js';
import { esc, HLS_JS, layout } from '../web/pages.js';
import { registerDemoRecorder } from './recorder.js';
import { DemoLive } from './virtualLive.js';

export interface DemoOptions {
  assetsDir: string;
  /** Diretório gravável para cortes em cache (na Vercel: /tmp). */
  workDir: string;
  tools: MediaTools;
  secret: string;
}

const HOME = { name: 'Tigres' };
const AWAY = { name: 'Leões' };
const IMMUTABLE = 'public, max-age=31536000, s-maxage=31536000, immutable';
/** Mantém o MP4 abaixo do limite de 4,5 MB de resposta da Vercel. */
const MAX_VIDEO_KBPS = 700;
const MAX_CACHED_CLIPS = 60;

interface ClipToken {
  s: number;
  e: number;
  t: number;
  sec: number;
  tag: ClipTag | null;
  h: number;
  a: number;
}

const createBody = z.object({
  playheadPdtMs: z.number().int().optional(),
  seconds: z.union([z.literal(15), z.literal(30)]).default(30),
  tag: z.enum(CLIP_TAGS).optional(),
  home: z.number().int().min(0).max(99).default(0),
  away: z.number().int().min(0).max(99).default(0),
});

export function registerDemo(app: FastifyInstance, opts: DemoOptions) {
  const live = new DemoLive(opts.assetsDir);
  registerDemoRecorder(app, { assetsDir: opts.assetsDir, workDir: opts.workDir, tools: opts.tools });
  const cacheDir = path.join(opts.workDir, 'demo-clips');
  const inflight = new Map<string, Promise<{ mp4: string; jpg: string }>>();

  const sign = (t: ClipToken) => {
    const body = Buffer.from(JSON.stringify(t)).toString('base64url');
    return `${body}.${createHmac('sha256', opts.secret).update(`demo.${body}`).digest('base64url').slice(0, 22)}`;
  };
  const verify = (token: string): ClipToken => {
    const [body, sig] = token.split('.');
    const expected = body ? createHmac('sha256', opts.secret).update(`demo.${body}`).digest('base64url').slice(0, 22) : '';
    if (!body || !sig || !safeEqual(sig, expected)) throw new HttpError(404, 'corte não encontrado');
    return JSON.parse(Buffer.from(body, 'base64url').toString()) as ClipToken;
  };
  const titleOf = (t: ClipToken) => autoClipTitle({ home: HOME, away: AWAY, score: { home: t.h, away: t.a }, tag: t.tag });
  const keyOf = (t: ClipToken) => createHash('sha256').update(`${t.s}-${t.e}`).digest('hex').slice(0, 16);
  const baseUrl = (req: FastifyRequest) => `${req.protocol}://${req.host}`;

  async function prune() {
    const files = await readdir(cacheDir).catch(() => [] as string[]);
    const mp4s = files.filter((f) => f.endsWith('.mp4')).sort();
    if (mp4s.length <= MAX_CACHED_CLIPS) return;
    const withTime = await Promise.all(mp4s.map(async (f) => ({ f, t: (await stat(path.join(cacheDir, f))).mtimeMs })));
    withTime.sort((a, b) => a.t - b.t);
    for (const { f } of withTime.slice(0, withTime.length - MAX_CACHED_CLIPS)) {
      await rm(path.join(cacheDir, f), { force: true });
      await rm(path.join(cacheDir, f.replace(/\.mp4$/, '.jpg')), { force: true });
    }
  }

  /** O mesmo caminho do worker de produção, lendo a live virtual do disco. */
  async function generate(t: ClipToken): Promise<{ mp4: string; jpg: string }> {
    const key = keyOf(t);
    const mp4 = path.join(cacheDir, `${key}.mp4`);
    const jpg = path.join(cacheDir, `${key}.jpg`);
    if (await stat(jpg).then(() => true, () => false)) return { mp4, jpg };

    // Espera o último segmento da janela ser "publicado".
    const lastSeq = Math.floor((t.e - 1) / 1000);
    const waitMs = (lastSeq + 2) * 1000 - Date.now();
    if (waitMs > 8000) throw new HttpError(409, 'janela no futuro');
    if (waitMs > 0) await new Promise((r) => setTimeout(r, waitMs));

    await mkdir(cacheDir, { recursive: true });
    const work = await mkdtemp(path.join(opts.workDir, 'demo-work-'));
    try {
      const firstSeq = Math.floor(t.s / 1000);
      const count = Math.min(200, live.edgeSeq(Date.now()) - firstSeq + 2);
      const initPath = path.join(work, 'init.mp4');
      const text = live.playlist(Date.now(), count, (seq) => path.join(work, `${seq}.m4s`), initPath);
      const pl = parseMediaPlaylist(text, path.join(work, 'index.m3u8'));
      const sel = selectSegments(pl, t.s, t.e);
      if (!sel?.complete) throw new HttpError(409, 'segmentos indisponíveis');

      await writeFile(initPath, live.init);
      await Promise.all(sel.segments.map((s) => writeFile(s.uri, live.fragment(Math.round(s.startMs! / 1000)))));
      const joined = await assembleSegments(sel.segments.map((s) => s.uri), pl.initUri, work);
      const outMp4 = path.join(work, 'clip.mp4');
      const outJpg = path.join(work, 'thumb.jpg');
      await cutClip(opts.tools, {
        input: joined,
        output: outMp4,
        offsetSec: sel.offsetSec,
        durationSec: sel.durationSec,
        watermarkImage: path.join(opts.assetsDir, 'watermark.png'),
        maxVideoKbps: MAX_VIDEO_KBPS,
      });
      const dur = await probeDurationSec(opts.tools, outMp4);
      await makeThumbnail(opts.tools, outMp4, outJpg, Math.max(0, dur * 0.8));
      await rename(outMp4, mp4);
      await rename(outJpg, jpg);
      void prune();
      return { mp4, jpg };
    } finally {
      await rm(work, { recursive: true, force: true });
    }
  }

  function ensure(t: ClipToken) {
    const key = keyOf(t);
    let p = inflight.get(key);
    if (!p) {
      p = generate(t).finally(() => inflight.delete(key));
      inflight.set(key, p);
    }
    return p;
  }

  // ---------- live virtual ----------

  app.get('/demo/live/index.m3u8', async (_req, reply) => {
    const text = live.playlist(Date.now(), 6, (seq) => `seg/${seq}.m4s`, 'init.mp4');
    return reply.type('application/vnd.apple.mpegurl').header('cache-control', 'public, max-age=1, s-maxage=1').send(text);
  });

  app.get('/demo/live/init.mp4', async (_req, reply) =>
    reply.type('video/mp4').header('cache-control', IMMUTABLE).send(live.init),
  );

  app.get('/demo/live/seg/:file', async (req, reply) => {
    const m = /^(\d{9,11})\.m4s$/.exec((req.params as { file: string }).file);
    const seq = m ? Number(m[1]) : NaN;
    if (!m || !live.isPublished(seq, Date.now())) throw new HttpError(404, 'segmento não encontrado');
    return reply.type('video/iso.segment').header('cache-control', IMMUTABLE).send(live.fragment(seq));
  });

  // ---------- o botão ----------

  app.post('/demo/clips', async (req) => {
    const b = createBody.parse(req.body ?? {});
    const now = Date.now();
    // Sem PDT do player (navegador antigo), assume ~6 s de atraso.
    let playhead = b.playheadPdtMs ?? now - 6000;
    if (playhead < now - 3 * 3600_000) throw new HttpError(400, 'momento muito antigo');
    playhead = Math.min(playhead, now - 1000);
    const win = computeClipWindow({ kind: 'viewer', playheadPdtMs: playhead }, b.seconds, { ingestDelayMs: 0, postRollMs: 1000 });
    const t: ClipToken = { s: win.startMs, e: win.endMs, t: win.tapPdtMs, sec: b.seconds, tag: b.tag ?? null, h: b.home, a: b.away };
    const token = sign(t);
    const base = baseUrl(req);
    return {
      token,
      title: titleOf(t),
      pageUrl: `${base}/demo/k/${token}`,
      videoUrl: `${base}/demo/clips/${token}.mp4`,
      thumbUrl: `${base}/demo/clips/${token}.jpg`,
      downloadUrl: `${base}/demo/clips/${token}.mp4?dl=1`,
    };
  });

  app.get('/demo/clips/:file', async (req, reply) => {
    const m = /^([\w-]+\.[\w-]+)\.(mp4|jpg)$/.exec((req.params as { file: string }).file);
    if (!m) throw new HttpError(404, 'corte não encontrado');
    const t = verify(m[1]!);
    const files = await ensure(t);
    if (m[2] === 'jpg') return sendFile(req, reply, files.jpg, { contentType: 'image/jpeg', cacheControl: IMMUTABLE });
    const dl = (req.query as { dl?: string }).dl;
    return sendFile(req, reply, files.mp4, {
      contentType: 'video/mp4',
      cacheControl: IMMUTABLE,
      downloadName: dl ? downloadFileName(titleOf(t), keyOf(t).slice(0, 8)) : undefined,
    });
  });

  // ---------- páginas ----------

  app.get('/demo/k/:token', async (req, reply) => {
    const token = (req.params as { token: string }).token;
    const t = verify(token);
    const base = baseUrl(req);
    const title = titleOf(t);
    const url = `${base}/demo/k/${token}`;
    const share = `https://wa.me/?text=${encodeURIComponent(`${title} ${url}`)}`;
    const body = `<video src="/demo/clips/${esc(token)}.mp4" poster="/demo/clips/${esc(token)}.jpg" controls playsinline preload="metadata"></video>
<h1>${esc(title)}</h1>
<p class="muted">Corte de ${t.sec} s · ${esc(new Date(t.t).toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo' }))}</p>
<a class="btn" href="/demo/clips/${esc(token)}.mp4?dl=1" download>⬇ Baixar vídeo (MP4)</a>
<a class="btn secondary" href="${esc(share)}">Enviar no WhatsApp</a>
<a class="btn ghost" href="/demo">← Voltar para a live</a>`;
    return reply
      .type('text/html; charset=utf-8')
      .header('cache-control', 'public, max-age=60')
      .send(layout({ title, description: 'Tigres x Leões · demonstração do Lance', image: `${base}/demo/clips/${token}.jpg`, video: `${base}/demo/clips/${token}.mp4`, url }, body));
  });

  app.get('/demo', async (req, reply) => {
    const body = `
<a class="btn" href="/demo/gravar">📹 Sou quem grava: abrir a câmera</a>
<p class="muted">Abaixo, a visão de quem assiste a uma live de teste.</p>
<video id="player" controls playsinline muted autoplay></video>
<div class="card score"><span>Tigres</span><span class="n" id="home">0</span><span>x</span><span class="n" id="away">0</span><span>Leões</span></div>
<div class="row">
  <button class="btn ghost pm" data-side="home" data-d="-1" aria-label="Tirar gol dos Tigres">−</button>
  <button class="btn ghost" data-side="home" data-d="1">+ Tigres</button>
  <button class="btn ghost" data-side="away" data-d="1">+ Leões</button>
  <button class="btn ghost pm" data-side="away" data-d="-1" aria-label="Tirar gol dos Leões">−</button>
</div>
<button id="cut" class="cut">CORTAR<small>últimos 30 s</small></button>
<div class="row">${[['gol', 'Gol'], ['defesa', 'Defesa'], ['jogada', 'Jogada']].map(([v, l]) => `<button class="btn ghost tag" data-tag="${v}">${l}</button>`).join('')}</div>
<p id="status" class="muted"></p>
<h2>Seus cortes</h2>
<div id="clips" class="grid"></div>
<p class="muted" style="margin-top:2rem">Demonstração do Lance: uma live de teste fica sempre no ar. Toque em CORTAR e o servidor recorta exatamente os 30 s que você acabou de ver, usando a posição real do seu player. Os cortes ficam salvos só neste navegador.</p>
<style>
.row{display:flex;gap:8px}.row .btn{flex:1;min-width:0}.row .pm{flex:0 0 52px}
button.btn{font:inherit;font-weight:800;cursor:pointer}
.cut{display:flex;flex-direction:column;align-items:center;justify-content:center;width:100%;min-height:110px;margin:.6rem 0;border-radius:22px;border:5px solid #fff;background:var(--live);color:#fff;font-size:2rem;font-weight:900}
.cut small{font-size:.9rem;font-weight:700}.cut:active{transform:scale(.97)}
.clip small{color:var(--muted)}
</style>`;
    const script = `<script src="${HLS_JS}"></script>
<script>
const v=document.getElementById('player');const src='/demo/live/index.m3u8';let hls=null;
if(window.Hls&&Hls.isSupported()){hls=new Hls({liveSyncDurationCount:3});hls.loadSource(src);hls.attachMedia(v)}
else if(v.canPlayType('application/vnd.apple.mpegurl')){v.src=src}
function playhead(){
  if(hls&&hls.playingDate)return hls.playingDate.getTime();
  if(v.getStartDate){const d=v.getStartDate();if(d&&!isNaN(d.getTime()))return d.getTime()+v.currentTime*1000}
  return null}
const score={home:0,away:0};
document.querySelectorAll('[data-side]').forEach(b=>b.onclick=()=>{const s=b.dataset.side;score[s]=Math.max(0,score[s]+Number(b.dataset.d));document.getElementById(s).textContent=score[s]});
const KEY='lance-demo-clips';
function load(){try{return JSON.parse(localStorage.getItem(KEY))||[]}catch(e){return[]}}
function save(l){try{localStorage.setItem(KEY,JSON.stringify(l.slice(0,30)))}catch(e){}}
function esc(s){return String(s).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';')}
function render(){const el=document.getElementById('clips');const l=load();
  el.innerHTML=l.length?l.map(c=>'<a class="clip" href="'+esc(c.pageUrl)+'"><img alt="" src="'+esc(c.thumbUrl)+'"><span>'+esc(c.title)+'</span>'+(c.readyMs?'<small>pronto em '+(c.readyMs/1000).toFixed(1).replace('.',',')+' s</small>':'')+'</a>').join(''):'<p class="muted">Nenhum corte ainda.</p>'}
render();
const status=document.getElementById('status');
async function cut(tag){
  const t0=Date.now();status.textContent='Salvando o lance…';
  try{
    const r=await fetch('/demo/clips',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({playheadPdtMs:playhead()??undefined,seconds:30,tag,home:score.home,away:score.away})});
    if(!r.ok)throw new Error((await r.json()).error||r.status);
    const c=await r.json();const l=load();l.unshift(c);save(l);render();
    status.textContent='Gerando o corte…';
    const img=new Image();
    img.onload=()=>{const l=load();const i=l.findIndex(x=>x.token===c.token);if(i>=0){l[i].readyMs=Date.now()-t0;save(l);render()}
      status.textContent='Corte pronto em '+((Date.now()-t0)/1000).toFixed(1).replace('.',',')+' s. Toque nele para assistir e baixar.'};
    img.onerror=()=>{status.textContent='Não deu para gerar o corte. Tente de novo.'};
    img.src=c.thumbUrl;
  }catch(e){status.textContent='Erro: '+e.message}}
document.getElementById('cut').onclick=()=>cut();
document.querySelectorAll('.tag').forEach(b=>b.onclick=()=>cut(b.dataset.tag));
</script>`;
    const base = baseUrl(req);
    return reply
      .type('text/html; charset=utf-8')
      .header('cache-control', 'no-store')
      .send(layout({ title: 'Lance — demonstração', description: 'Live de teste com corte de 30 s', url: `${base}/demo` }, body, script));
  });
}
