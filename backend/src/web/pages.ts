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

const ICONS = {
  play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M8 5v14l11-7z"/></svg>',
  download: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 3a1 1 0 0 1 1 1v9.6l3.3-3.3a1 1 0 1 1 1.4 1.4l-5 5a1 1 0 0 1-1.4 0l-5-5a1 1 0 1 1 1.4-1.4L11 13.6V4a1 1 0 0 1 1-1zM5 19h14a1 1 0 1 1 0 2H5a1 1 0 1 1 0-2z"/></svg>',
  whatsapp: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2c-1.5 0-3-.4-4.3-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1-.7-.3-2-.9-2.9-2.6-.2-.4.2-.4.6-1.2.1-.2 0-.3 0-.4l-.8-1.9c-.2-.5-.4-.4-.6-.4h-.5c-.2 0-.4.1-.7.3-.2.3-.9.9-.9 2.2s.9 2.5 1 2.7c.1.2 1.8 2.8 4.4 3.9 1.6.7 2.3.8 3.1.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.1-1.2l-.4-.2z"/></svg>',
};

export function icon(name: keyof typeof ICONS): string {
  return `<span class="ic">${ICONS[name]}</span>`;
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
<meta name="theme-color" content="#07090d">
<style>
:root{--bg:#07090d;--card:#10151c;--card2:#161d27;--line:#232c38;--fg:#f5f7fa;--muted:#8b98a9;
 --accent:#22c55e;--accent-fg:#03140a;--live:#ef4444;--wa:#25d366;--radius:16px}
*{box-sizing:border-box}
body{margin:0;background:radial-gradient(1200px 500px at 50% -200px,#12301f 0%,var(--bg) 60%) fixed,var(--bg);color:var(--fg);
 font:16px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;-webkit-font-smoothing:antialiased}
.top{position:sticky;top:0;z-index:3;display:flex;align-items:center;gap:10px;padding:12px 16px;
 background:rgba(7,9,13,.82);backdrop-filter:blur(10px);border-bottom:1px solid var(--line)}
.brand{display:flex;align-items:center;gap:8px;font-weight:900;letter-spacing:.02em;text-decoration:none;font-size:1.05rem}
.mark{width:28px;height:28px;border-radius:8px;background:var(--accent);color:var(--accent-fg);display:grid;place-items:center;font-weight:900}
main{max-width:880px;margin:0 auto;padding:16px 16px 48px}
a{color:inherit}
h1{font-size:1.4rem;line-height:1.25;margin:.75rem 0 .25rem}
h2{font-size:1.05rem;margin:1.6rem 0 .6rem;color:var(--muted);text-transform:uppercase;letter-spacing:.08em}
.muted{color:var(--muted)}
.card{background:var(--card);border:1px solid var(--line);border-radius:var(--radius);padding:14px}
video{display:block;width:100%;border-radius:var(--radius);background:#000;aspect-ratio:16/9;box-shadow:0 10px 40px rgba(0,0,0,.45)}
video.portrait{aspect-ratio:9/16;max-height:78vh;width:auto;max-width:100%;margin:0 auto}
.ic{display:inline-flex;width:1.25em;height:1.25em}.ic svg{width:100%;height:100%}
.btn{display:flex;align-items:center;justify-content:center;gap:.55rem;width:100%;min-height:56px;border:0;border-radius:14px;
 background:var(--accent);color:var(--accent-fg);font-weight:800;font-size:1.05rem;text-decoration:none;margin:.55rem 0;cursor:pointer;font-family:inherit}
.btn:active{transform:scale(.98)}
.btn.secondary{background:var(--wa);color:#05210f}.btn.ghost{background:transparent;color:var(--fg);border:1.5px solid var(--line)}
.pill{display:inline-flex;align-items:center;gap:6px;padding:4px 10px;border-radius:999px;font-size:.8rem;font-weight:800;letter-spacing:.04em;
 background:var(--card2);color:var(--muted);border:1px solid var(--line)}
.pill.live{background:var(--live);color:#fff;border-color:transparent}
.pill.live::before{content:"";width:7px;height:7px;border-radius:50%;background:#fff;animation:blink 1.2s infinite}
@keyframes blink{50%{opacity:.25}}
.score{display:grid;grid-template-columns:1fr auto 1fr;align-items:center;gap:10px;padding:14px 16px;margin-top:12px}
.score .team{display:flex;align-items:center;gap:8px;font-weight:800;min-width:0}
.score .team span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.score .team.away{justify-content:flex-end;text-align:right}
.score .dot{flex:0 0 12px;height:12px;border-radius:4px;background:var(--muted)}
.score .mid{display:flex;flex-direction:column;align-items:center}
.score .nums{display:flex;align-items:center;gap:10px;font-size:2rem;font-weight:900;font-variant-numeric:tabular-nums}
.score .nums i{font-style:normal;color:var(--muted);font-size:1.2rem}
.score .clock{font-size:.85rem;color:var(--muted);font-weight:700;font-variant-numeric:tabular-nums}
.score.compact{grid-template-columns:1fr}.score.compact .clock{font-size:1rem}
.meta{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:.4rem 0}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:12px}
.clip{display:block;text-decoration:none;border-radius:14px;overflow:hidden;background:var(--card);border:1px solid var(--line)}
.clip .th{position:relative;display:block}
.clip img,.clip video{display:block;width:100%;aspect-ratio:16/9;object-fit:cover;background:#000;border-radius:0;box-shadow:none}
.clip .play{position:absolute;inset:0;display:grid;place-items:center}
.clip .play .ic{width:42px;height:42px;padding:9px;border-radius:50%;background:rgba(0,0,0,.55);color:#fff}
.clip .dur{position:absolute;right:6px;bottom:6px;background:rgba(0,0,0,.7);color:#fff;font-size:.72rem;font-weight:700;padding:2px 6px;border-radius:6px}
.clip span.t{display:block;font-size:.85rem;font-weight:600;padding:8px 10px 10px;line-height:1.3}
.clip small{display:block;padding:0 10px 10px;color:var(--muted)}
.grid .empty{grid-column:1/-1}
.empty{padding:28px 16px;text-align:center;color:var(--muted);border:1.5px dashed var(--line);border-radius:var(--radius)}
input{width:100%;min-height:56px;font-size:1.4rem;border-radius:14px;border:1.5px solid var(--line);background:var(--card);color:var(--fg);padding:0 12px;text-align:center;letter-spacing:.3em}
footer{margin-top:40px;text-align:center;color:var(--muted);font-size:.8rem}
</style>
</head>
<body><header class="top"><a class="brand" href="/"><span class="mark">L</span>Lance</a></header>
<main>${body}<footer>Lance · gravado com o celular, cortado na hora</footer></main>${scripts}</body></html>`;
}

function whatsappLink(text: string, url: string): string {
  return `https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}`;
}

function fmtClock(ms: number): string {
  const t = Math.max(0, Math.floor(ms / 1000));
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
}

/**
 * Placar de quem assiste: só leitura e só com o que quem grava liberou.
 * Retorna '' quando placar e tempo estão escondidos.
 */
export function scoreCard(game: Game): string {
  const { scoreboard: showScore, clock: showClock } = game.display;
  if (!showScore && !showClock) return '';
  const sb = game.scoreboard;
  const elapsed = sb.clockRunning ? sb.clockElapsedMs + (Date.now() - sb.clockUpdatedAtMs) : sb.clockElapsedMs;
  const clock = showClock ? `<span class="clock" data-clock>${sb.period}ºT · ${fmtClock(elapsed)}</span>` : '';
  if (!showScore) return `<div class="card score compact" data-score><div class="mid">${clock}</div></div>`;
  const dot = (c?: string) => `<i class="dot" style="background:${esc(c ?? '#8b98a9')}"></i>`;
  return `<div class="card score" data-score>
  <div class="team">${dot(game.homeTeam.color)}<span>${esc(game.homeTeam.name)}</span></div>
  <div class="mid"><div class="nums"><b data-home>${sb.home}</b><i>x</i><b data-away>${sb.away}</b></div>${clock}</div>
  <div class="team away"><span>${esc(game.awayTeam.name)}</span>${dot(game.awayTeam.color)}</div>
</div>`;
}

async function clipGrid(ctx: Ctx, clips: Clip[]): Promise<string> {
  if (clips.length === 0) return '<p class="empty">Nenhum corte ainda. Os melhores lances aparecem aqui.</p>';
  const views = await Promise.all(clips.map((c) => clipView(ctx, c)));
  return `<div class="grid">${views
    .map(
      (c) => `<a class="clip" href="/k/${esc(c.id)}">
  <span class="th"><img loading="lazy" alt="" src="${esc(c.thumbUrl ?? '')}"><span class="play">${icon('play')}</span>${c.durationSec ? `<span class="dur">${fmtClock(c.durationSec * 1000).replace(/^0/, '')}</span>` : ''}</span>
  <span class="t">${esc(c.title)}</span></a>`,
    )
    .join('')}</div>`;
}

function brl(cents: number): string {
  return (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

/** Corte à venda: a prévia acima; aqui o Pix para baixar o vídeo limpo. */
function buyBox(clipId: string, priceCents: number, pin: string | null): string {
  return `<div id="comprar" class="buy" data-clip="${esc(clipId)}" data-pin="${esc(pin ?? '')}">
<p class="muted">Você está vendo uma prévia. O vídeo completo, sem marca d'água e em alta qualidade, sai por <b>${esc(brl(priceCents))}</b> no Pix.</p>
<button class="btn" id="buy-btn" type="button">${icon('download')} Comprar e baixar · ${esc(brl(priceCents))}</button>
<div id="buy-pix" hidden>
  <img id="buy-qr" alt="QR Code do Pix" style="width:220px;height:220px;background:#fff;border-radius:8px;padding:6px">
  <p class="muted">Abra o app do banco e pague com o QR ou com o código abaixo. A página libera o download sozinha.</p>
  <textarea id="buy-code" readonly rows="3" style="width:100%"></textarea>
  <button class="btn secondary" id="buy-copy" type="button">Copiar código Pix</button>
  <button class="btn secondary" id="buy-dev" type="button" hidden>Simular pagamento (teste)</button>
</div>
<a class="btn" id="buy-dl" hidden download>${icon('download')} Baixar vídeo (MP4)</a>
<p class="muted" id="buy-msg"></p>
</div>`;
}

/** Compra sem conta: o token fica no navegador e libera o download depois. */
const BUY_SCRIPT = `<script>(()=>{const box=document.getElementById('comprar');if(!box)return;const id=box.dataset.clip,pin=box.dataset.pin,K='lance.buy.'+id;
const $=s=>document.getElementById(s),msg=t=>$('buy-msg').textContent=t;let st=null;try{st=JSON.parse(localStorage.getItem(K)||'null')}catch(e){}
const h=pin?{'x-game-pin':pin,'content-type':'application/json'}:{'content-type':'application/json'};
function show(s){if(s.status==='approved'&&s.downloadUrl){$('buy-pix').hidden=true;$('buy-btn').hidden=true;const a=$('buy-dl');a.href=s.downloadUrl;a.hidden=false;msg('Pagamento confirmado. Obrigado!');return true}
if(s.status==='pending'&&s.pix){$('buy-btn').hidden=true;$('buy-pix').hidden=false;$('buy-qr').src='data:image/png;base64,'+s.pix.qrBase64;$('buy-code').value=s.pix.copyPaste;$('buy-dev').hidden=s.provider!=='fake';msg('Aguardando o pagamento…');return false}
if(s.status!=='pending'){localStorage.removeItem(K);st=null;$('buy-pix').hidden=true;$('buy-btn').hidden=false;msg('O Pix expirou ou foi cancelado. Gere outro.')}return true}
async function poll(){if(!st)return;try{const r=await fetch('/v1/clip-sales/'+st.id+'?token='+encodeURIComponent(st.token));if(r.ok&&show(await r.json()))return}catch(e){}setTimeout(poll,3000)}
$('buy-btn').onclick=async()=>{msg('Gerando o Pix…');const r=await fetch('/v1/clips/'+id+'/purchase',{method:'POST',headers:h,body:'{}'});const j=await r.json();if(!r.ok){msg(j.error||'Não deu para gerar o Pix.');return}
st={id:j.sale.id,token:j.token};localStorage.setItem(K,JSON.stringify(st));show(j.sale);setTimeout(poll,3000)};
$('buy-copy').onclick=()=>{navigator.clipboard&&navigator.clipboard.writeText($('buy-code').value);msg('Código copiado.')};
$('buy-dev').onclick=async()=>{await fetch('/v1/clip-sales/'+st.id+'/dev-approve?token='+encodeURIComponent(st.token),{method:'POST'});poll()};
if(st)poll();})()</script>`;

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
    if (clip.expiresAt != null && clip.expiresAt <= Date.now()) {
      return html(
        reply,
        410,
        layout(
          { title: 'Corte expirou', url },
          `<h1>Este corte expirou</h1><p class="muted">No plano grátis os cortes ficam guardados por 7 dias. Com o Pro, ficam para sempre.</p>`,
        ),
      );
    }
    if (!(await canViewGame(ctx, req, game))) return html(reply, 403, layout({ title: 'Jogo privado', url }, pinForm(url)));

    const v = await clipView(ctx, clip);
    const pin = (req.query as { pin?: string }).pin;
    const pinQ = pin ? `?pin=${encodeURIComponent(pin)}` : '';
    const portrait = game.orientation === 'portrait' ? ' class="portrait"' : '';
    const body =
      clip.status === 'ready'
        ? `<video${portrait} src="${esc(v.videoUrl)}" poster="${esc(v.thumbUrl ?? '')}" controls playsinline preload="metadata"></video>
<h1>${esc(clip.title)}</h1>
<div class="meta"><a class="pill" href="/j/${esc(game.id)}${pinQ}">${esc(game.title)}</a>${clip.durationSec ? `<span class="pill">${Math.round(clip.durationSec)} s</span>` : ''}</div>
${v.forSale?.locked ? buyBox(clip.id, v.forSale.priceCents, pin ?? null) : `<a class="btn" href="/v1/clips/${esc(clip.id)}/download${pinQ}" download>${icon('download')} Baixar vídeo (MP4)</a>`}
${game.visibility === 'public' ? `<a class="btn secondary" href="${esc(whatsappLink(clip.title, url))}">${icon('whatsapp')} Enviar no WhatsApp</a>` : ''}`
        : `<h1>${esc(clip.title)}</h1><p class="muted">${clip.status === 'failed' ? 'Não foi possível gerar este corte.' : 'Gerando o corte… a página atualiza sozinha.'}</p>`;
    const buyJs = v.forSale?.locked ? BUY_SCRIPT : '';
    const refresh = clip.status === 'pending' || clip.status === 'processing' ? '<script>setTimeout(()=>location.reload(),2000)</script>' : '';
    return html(
      reply,
      200,
      layout({ title: clip.title, description: game.title, image: v.thumbUrl, video: v.forSale?.locked ? null : v.videoUrl, url }, body, refresh + buyJs),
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
    // "Só gravar": sem player de live; os melhores momentos aparecem conforme são cortados.
    const streaming = game.status === 'live' && game.mode === 'live';
    const status =
      game.status === 'live'
        ? streaming
          ? '<span class="pill live">AO VIVO</span>'
          : '<span class="pill live">GRAVANDO AGORA</span>'
        : game.status === 'ended'
          ? '<span class="pill">Encerrado</span>'
          : '<span class="pill">Em breve</span>';
    const portrait = game.orientation === 'portrait' ? ' class="portrait"' : '';
    const recordOnlyNote =
      game.status === 'live' && !streaming
        ? '<p class="muted">Este jogo está sendo gravado, sem transmissão ao vivo. Os melhores momentos aparecem abaixo assim que são cortados.</p>'
        : '';
    const body = `
${streaming ? `<video id="player"${portrait} controls playsinline muted autoplay></video>` : ''}
<h1>${esc(game.title)}</h1>
<div class="meta">${status}</div>
${recordOnlyNote}
${scoreCard(game)}
${game.visibility === 'public' ? `<a class="btn secondary" href="${esc(whatsappLink(game.title, url))}">${icon('whatsapp')} Chamar a família no WhatsApp</a>` : ''}
<h2>Melhores momentos</h2>
${await clipGrid(ctx, clips)}`;
    // Placar e tempo só leitura: atualizados a partir do servidor, nunca editáveis aqui.
    const scripts =
      streaming
        ? `<script src="${HLS_JS}"></script>
<script>
const v=document.getElementById('player');const src=${JSON.stringify(src)};
if(v.canPlayType('application/vnd.apple.mpegurl')){v.src=src}
else if(window.Hls&&Hls.isSupported()){const h=new Hls({lowLatencyMode:true,liveSyncDurationCount:2});h.loadSource(src);h.attachMedia(v)}
let g=${JSON.stringify({ scoreboard: sb, display: game.display })};let at=Date.now();
const pad=(n)=>String(n).padStart(2,'0');
function paint(){const s=g.scoreboard;const el=document.querySelector('[data-clock]');
 const ms=s.clockRunning?s.clockElapsedMs+(Date.now()-at)+(at-s.clockUpdatedAtMs):s.clockElapsedMs;const t=Math.max(0,Math.floor(ms/1000));
 if(el&&g.display.clock)el.textContent=s.period+'ºT · '+pad(Math.floor(t/60))+':'+pad(t%60);
 const h=document.querySelector('[data-home]'),a=document.querySelector('[data-away]');if(h&&a){h.textContent=s.home;a.textContent=s.away}}
setInterval(paint,1000);
setInterval(()=>fetch(location.pathname.replace('/j/','/v1/games/')+location.search).then(r=>r.json()).then(n=>{
 const changed=n.display.scoreboard!==g.display.scoreboard||n.display.clock!==g.display.clock;g=n;at=Date.now();if(changed)location.reload();paint()}).catch(()=>{}),5000);
</script>`
        : '';
    const desc = game.display.scoreboard ? `${game.homeTeam.name} ${sb.home} x ${sb.away} ${game.awayTeam.name}` : game.title;
    return html(reply, 200, layout({ title: game.title, description: desc, url }, body, scripts));
  });

  app.get('/c/:handle', async (req, reply) => {
    const channel = await store.getChannelByHandle((req.params as { handle: string }).handle);
    if (!channel) return notFound(reply, 'Canal');
    const [games, clips] = await Promise.all([
      store.listGamesByChannel(channel.id, { publicOnly: true, limit: 10 }),
      store.listClipsByChannel(channel.id, { publicOnly: true, limit: 60 }),
    ]);
    const live = games.filter((g: Game) => g.status === 'live');
    const initials = channel.name.split(/\s+/).map((w) => w[0] ?? '').join('').slice(0, 2).toUpperCase();
    const body = `<div class="meta" style="gap:14px;margin-top:8px"><span class="mark" style="width:56px;height:56px;border-radius:16px;font-size:1.3rem">${esc(initials)}</span>
<div><h1 style="margin:0">${esc(channel.name)}</h1><p class="muted" style="margin:0">@${esc(channel.handle)}${channel.bio ? ` · ${esc(channel.bio)}` : ''}</p></div></div>
${live.map((g) => `<a class="btn" href="/j/${esc(g.id)}"><span class="pill live">AO VIVO</span> ${esc(g.title)}</a>`).join('')}
<h2>Melhores momentos</h2>${await clipGrid(ctx, clips)}`;
    return html(reply, 200, layout({ title: channel.name, description: `Cortes de @${channel.handle}`, url: `${base}/c/${channel.handle}` }, body));
  });
}
