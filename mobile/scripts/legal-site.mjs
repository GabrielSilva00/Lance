/**
 * Gera o site com a política de privacidade, os termos e a página de excluir
 * conta (pedidos pelo Google Play) a partir de src/lib/legal.ts.
 *   node --experimental-strip-types scripts/legal-site.mjs [e-mail de contato]
 * Saída: ../site (publicar no Cloudflare Pages).
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const { PRIVACY, TERMS, LEGAL_UPDATED } = await import(join(here, '../src/lib/legal.ts'));
const app = JSON.parse(readFileSync(join(here, '../app.json'), 'utf8'));
const email = process.argv[2] || app.expo.extra.supportEmail || '';
const out = join(here, '../../site');
mkdirSync(out, { recursive: true });

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const contact = email ? `<p class="contact">Contato: <a href="mailto:${esc(email)}">${esc(email)}</a></p>` : '<p class="contact">Contato: pelo app, em Perfil → Falar com a gente.</p>';

const page = (title, body) => `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} · Lance</title>
<style>
:root { --bg:#0b0f14; --fg:#f2f2f2; --muted:#a7adb5; --accent:#F5C000; }
@media (prefers-color-scheme: light) { :root { --bg:#ffffff; --fg:#14171a; --muted:#5b636c; --accent:#b38a00; } }
* { box-sizing: border-box; }
body { margin:0; background:var(--bg); color:var(--fg); font:16px/1.6 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
main { max-width: 720px; margin: 0 auto; padding: 32px 16px 64px; }
header a { color: var(--fg); text-decoration: none; font-weight: 800; font-style: italic; font-size: 28px; letter-spacing: .5px; }
header a span { color: var(--accent); }
h1 { font-size: 30px; margin: 24px 0 4px; }
h2 { font-size: 19px; margin: 28px 0 6px; }
.muted { color: var(--muted); }
a { color: var(--accent); }
nav { display:flex; gap:16px; flex-wrap:wrap; margin-top: 40px; font-size: 15px; }
.contact { margin-top: 28px; }
ol { padding-left: 20px; }
</style>
</head>
<body><main>
<header><a href="./">LANCE<span>/</span></a></header>
${body}
${contact}
<nav><a href="./privacidade.html">Privacidade</a><a href="./termos.html">Termos</a><a href="./excluir-conta.html">Excluir conta</a></nav>
</main></body></html>
`;

const doc = (d) =>
  page(
    d.title,
    `<h1>${esc(d.title)}</h1><p class="muted">Atualizado em ${LEGAL_UPDATED}</p><p>${esc(d.intro)}</p>` +
      d.sections.map((s) => `<h2>${esc(s.h)}</h2>` + s.p.map((p) => `<p>${esc(p)}</p>`).join('')).join(''),
  );

writeFileSync(join(out, 'privacidade.html'), doc(PRIVACY));
writeFileSync(join(out, 'termos.html'), doc(TERMS));
writeFileSync(
  join(out, 'excluir-conta.html'),
  page(
    'Excluir conta',
    `<h1>Excluir sua conta do Lance</h1>
<p>Você pode excluir a conta e os dados a qualquer momento.</p>
<h2>Pelo app</h2>
<ol><li>Abra o Lance e toque no seu perfil.</li><li>Toque em <b>Excluir minha conta</b>.</li><li>Digite a senha e confirme. Se quiser, marque <b>Apagar também jogos e vídeos</b>.</li></ol>
<h2>Sem o app</h2>
<p>Mande um e-mail para o contato abaixo, a partir do e-mail da conta, com o assunto "Excluir conta". Respondemos em até 15 dias.</p>
<h2>O que é apagado</h2>
<p>Nome, e-mail, CPF, senha, jogos e cortes ligados à conta. Fica guardado só um código (hash) do e-mail e do CPF, para o teste grátis não ser usado de novo. Assinaturas do Google Play são canceladas na Play Store.</p>`,
  ),
);
writeFileSync(
  join(out, 'index.html'),
  page(
    'Lance',
    `<h1>Grave o jogo. Corte o lance.</h1>
<p>O Lance grava o jogo com placar, salva os melhores lances com um toque e faz a live no YouTube, Instagram e Facebook.</p>`,
  ),
);
console.log('site gerado em', out);
