/**
 * Páginas web leves para quem recebe o link no WhatsApp: assistir sem
 * instalar nada e baixar o corte em até 3 toques.
 */
import type { FastifyInstance, FastifyReply } from 'fastify';
import { canViewGame, clipView, gameView, type Ctx } from '../context.js';
import type { Clip, Game } from '../store/types.js';

export const HLS_JS = 'https://cdn.jsdelivr.net/npm/hls.js@1.5.17/dist/hls.min.js';

export function esc(s: unknown): string {
  return String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

export interface PageMeta {
  title: string;
  description?: string;
  image?: string | null;
  video?: string | null;
  url: string;
}

export function layout(meta: PageMeta, body: string, scripts = ''): string {
  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(meta.title)} · Lance</title>
<meta property="og:site_name" content="Lance">
<meta property="og:title" content="${esc(meta.title)}">
<meta property="og:url" content="${esc(meta.url)}">
${meta.description ? `<meta property="og:description" content="${esc(meta.description)}">` : ''}
${meta.image ? `<meta property="og:image" content="${esc(meta.image)}">` : ''}
${meta.video ? `<meta property="og:video" content="${esc(meta.video)}"><meta property="og:video:type" content="video/mp4">` : ''}
<meta name="theme-color" content="#0b0f14">
<style>
:root{--bg:#0b0f14;--card:#151b23;--fg:#f4f7fb;--muted:#9aa7b6;--accent:#22c55e;--live:#ef4444}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--fg);font:16px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
main{max-width:860px;margin:0 auto;padding:16px}
a{color:inherit}h1{font-size:1.35rem;margin:.5rem 0}
.muted{color:var(--muted)}.card{background:var(--card);border-radius:14px;padding:12px}
video{width:100%;border-radius:12px;background:#000;aspect-ratio:16/9}
.btn{display:flex;align-items:center;justify-content:center;gap:.5rem;width:100%;min-height:56px;border:0;border-radius:14px;
 background:var(--accent);color:#04120a;font-weight:800;font-size:1.1rem;text-decoration:none;margin:.5rem 0}
.btn.secondary{background:#25d366}.btn.ghost{background:transparent;color:var(--fg);border:2px solid #2a3442}
.score{display:flex;justify-content:center;align-items:center;gap:1rem;font-weight:800;font-size:1.4rem;padding:.6rem}
.score .n{font-size:2rem;min-width:2ch;text-align:center}.live{color:var(--live);font-weight:800}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:10px}
.clip{display:block;text-decoration:none}.clip img{width:100%;aspect-ratio:16/9;object-fit:cover;border-radius:10px;background:#000}
.clip span{display:block;font-size:.85rem;margin-top:.25rem}
input{width:100%;min-height:52px;font-size:1.3rem;border-radius:12px;border:2px solid #2a3442;background:#0f141b;color:var(--fg);padding:0 12px;text-align:center;letter-spacing:.3em}
</style>
</head>
<body><main>${body}</main>${scripts}</body></html>`;
}

function whatsappLink(text: string, url: string): string {
  return `https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}`;
}

async function clipGrid(ctx: Ctx, clips: Clip[]): Promise<string> {
  if (clips.length === 0) return '<p class="muted">Nenhum corte ainda.</p>';
  const views = await Promise.all(clips.map((c) => clipView(ctx, c)));
  return `<div class="grid">${views
    .map(
      (c) => `<a class="clip" href="/k/${esc(c.id)}">
  <img loading="lazy" alt="" src="${esc(c.thumbUrl ?? '')}">
  <span>${esc(c.title)}</span></a>`,
    )
    .join('')}</div>`;
}

function pinForm(action: string): string {
  return `<h1>Jogo privado</h1><p class="muted">Peça o PIN para quem está transmitindo.</p>
<form method="get" action="${esc(action)}"><input name="pin" inputmode="numeric" pattern="[0-9]{4,8}" autocomplete="off" required>
<button class="btn" type="submit">Entrar</button></form>`;
}

function html(reply: FastifyReply, code: number, page: string) {
  return reply.code(code).type('text/html; charset=utf-8').header('cache-control', 'no-store').send(page);
}

export function registerPages(app: FastifyInstance, ctx: Ctx) {
  const { store, cfg } = ctx;
  const base = cfg.publicBaseUrl;

  const notFound = (reply: FastifyReply, what: string) =>
    html(reply, 404, layout({ title: 'Não encontrado', url: base }, `<h1>${esc(what)} não encontrado</h1>`));

  app.get('/k/:id', async (req, reply) => {
    const clip = await store.getClip((req.params as { id: string }).id);
    const game = clip ? await store.getGame(clip.gameId) : null;
    if (!clip || !game) return notFound(reply, 'Corte');
    const url = `${base}/k/${clip.id}`;
    if (!(await canViewGame(ctx, req, game))) return html(reply, 403, layout({ title: 'Jogo privado', url }, pinForm(url)));

    const v = await clipView(ctx, clip);
    const pin = (req.query as { pin?: string }).pin;
    const pinQ = pin ? `?pin=${encodeURIComponent(pin)}` : '';
    const body =
      clip.status === 'ready'
        ? `<video src="${esc(v.videoUrl)}" poster="${esc(v.thumbUrl ?? '')}" controls playsinline preload="metadata"></video>
<h1>${esc(clip.title)}</h1>
<p class="muted"><a href="/j/${esc(game.id)}${pinQ}">${esc(game.title)}</a></p>
<a class="btn" href="/v1/clips/${esc(clip.id)}/download${pinQ}" download>⬇ Baixar vídeo (MP4)</a>
${game.visibility === 'public' ? `<a class="btn secondary" href="${esc(whatsappLink(clip.title, url))}">Enviar no WhatsApp</a>` : ''}`
        : `<h1>${esc(clip.title)}</h1><p class="muted">${clip.status === 'failed' ? 'Não foi possível gerar este corte.' : 'Gerando o corte… a página atualiza sozinha.'}</p>`;
    const refresh = clip.status === 'pending' || clip.status === 'processing' ? '<script>setTimeout(()=>location.reload(),2000)</script>' : '';
    return html(
      reply,
      200,
      layout({ title: clip.title, description: game.title, image: v.thumbUrl, video: v.videoUrl, url }, body, refresh),
    );
  });

  app.get('/j/:id', async (req, reply) => {
    const game = await store.getGame((req.params as { id: string }).id);
    if (!game) return notFound(reply, 'Jogo');
    const url = `${base}/j/${game.id}`;
    if (!(await canViewGame(ctx, req, game))) return html(reply, 403, layout({ title: 'Jogo privado', url }, pinForm(url)));

    const v = gameView(ctx, game);
    const pin = (req.query as { pin?: string }).pin;
    const src = pin ? `${v.playbackUrl}?pin=${encodeURIComponent(pin)}` : v.playbackUrl;
    const clips = await store.listClipsByGame(game.id, { readyOnly: true, limit: 60 });
    const sb = game.scoreboard;
    const status =
      game.status === 'live' ? '<span class="live">● AO VIVO</span>' : game.status === 'ended' ? '<span class="muted">Encerrado</span>' : '<span class="muted">Em breve</span>';
    const body = `
${game.status === 'live' ? `<video id="player" controls playsinline muted autoplay></video>` : ''}
<h1>${esc(game.title)}</h1>
<div class="card score"><span>${esc(game.homeTeam.name)}</span><span class="n">${sb.home}</span><span>x</span><span class="n">${sb.away}</span><span>${esc(game.awayTeam.name)}</span></div>
<p>${status}</p>
${game.visibility === 'public' ? `<a class="btn secondary" href="${esc(whatsappLink(game.title, url))}">Chamar a família no WhatsApp</a>` : ''}
<h2>Cortes</h2>
${await clipGrid(ctx, clips)}`;
    const scripts =
      game.status === 'live'
        ? `<script src="${HLS_JS}"></script>
<script>
const v=document.getElementById('player');const src=${JSON.stringify(src)};
if(v.canPlayType('application/vnd.apple.mpegurl')){v.src=src}
else if(window.Hls&&Hls.isSupported()){const h=new Hls({lowLatencyMode:true,liveSyncDurationCount:2});h.loadSource(src);h.attachMedia(v)}
setInterval(()=>fetch(location.pathname.replace('/j/','/v1/games/')+location.search).then(r=>r.json()).then(g=>{
 const n=document.querySelectorAll('.score .n');n[0].textContent=g.scoreboard.home;n[1].textContent=g.scoreboard.away}).catch(()=>{}),5000);
</script>`
        : '';
    return html(reply, 200, layout({ title: game.title, description: `${sb.home} x ${sb.away}`, url }, body, scripts));
  });

  app.get('/c/:handle', async (req, reply) => {
    const channel = await store.getChannelByHandle((req.params as { handle: string }).handle);
    if (!channel) return notFound(reply, 'Canal');
    const [games, clips] = await Promise.all([
      store.listGamesByChannel(channel.id, { publicOnly: true, limit: 10 }),
      store.listClipsByChannel(channel.id, { publicOnly: true, limit: 60 }),
    ]);
    const live = games.filter((g: Game) => g.status === 'live');
    const body = `<h1>${esc(channel.name)}</h1><p class="muted">@${esc(channel.handle)}${channel.bio ? ` · ${esc(channel.bio)}` : ''}</p>
${live.map((g) => `<a class="btn" href="/j/${esc(g.id)}">● Ao vivo: ${esc(g.title)}</a>`).join('')}
<h2>Cortes</h2>${await clipGrid(ctx, clips)}`;
    return html(reply, 200, layout({ title: channel.name, description: `Cortes de @${channel.handle}`, url: `${base}/c/${channel.handle}` }, body));
  });
}
