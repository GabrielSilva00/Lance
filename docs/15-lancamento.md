# 15 · Lançamento no Google Play

Status em 05/11/2026. A primeira parte já está no código. A segunda depende de
contas, chaves e cadastros que só você pode fazer. Ela está **em ordem**: siga de
cima para baixo.

## Já feito no código

| Item | Onde |
|---|---|
| Versão 1.0.0 e `versionCode` automático (número do build) | `mobile/app.json`, `mobile/app.config.js` |
| Versão da loja sem contas de teste, sem "Pro de teste" e sem login de servidor de desenvolvimento | `LANCE_RELEASE=1` → `src/lib/build.ts` |
| Versão da loja sem tráfego HTTP aberto (só HTTPS) e sem a permissão de janela sobreposta | `app.config.js` |
| `.aab` assinado com a chave de envio, gerado no GitHub | `.github/workflows/android-release.yml`, `plugins/withReleaseSigning.js` |
| Política de privacidade e termos de uso (LGPD) dentro do app | Perfil → Privacidade e ajuda (`src/lib/legal.ts`) |
| Aceite dos termos no cadastro | `src/app/signup.tsx` |
| Excluir conta dentro do app (com opção de apagar os vídeos) | Perfil → Excluir minha conta |
| Site com política, termos e página de excluir conta (o Play pede os links) | pasta `site/` (gerar de novo com `npm run site` em `mobile/`) |
| CPF e e-mail de quem já usou o teste guardados só como hash | `src/state/accounts.ts` |
| Tela de erro amigável se alguma tela quebrar | `src/app/_layout.tsx` |
| Ícone 512 px e imagem de destaque 1024×500 para a loja | pasta `store/` |
| Gravação e live com o app em segundo plano (serviço de câmera/microfone) | `RecordingService.kt` |

Na versão da loja, o botão "Assinar" mostra "Assinatura em breve" até o
passo 9 (Google Play Billing) ficar pronto. Até lá, quem grava usa o teste de
7 dias e depois o Grátis.

## Falta fazer (manual, nesta ordem)

### 1. Dados do responsável (5 min)

- Escolha o e-mail de contato e coloque em `mobile/app.json` → `extra.supportEmail`.
  Ele aparece no app, na política e no site.
- Em `mobile/src/lib/legal.ts`, troque `CONTROLLER` pelo seu nome completo (ou
  razão social e CNPJ, se abrir empresa).
- Me mande os dois que eu atualizo e gero o site de novo.

### 2. Conta de desenvolvedor do Google Play (US$ 25, 1 a 3 dias)

- <https://play.google.com/console/signup>. Conta pessoal pede documento e
  verificação do celular.
- Contas pessoais novas precisam de um **teste fechado com 12 pessoas por 14
  dias** antes de liberar a produção. Junte 12 contatos (Gmail) desde já.

### 3. Chave de envio (10 min, uma vez só)

No computador com o Android Studio instalado, abra um terminal e rode
(o `keytool` vem junto com o Android Studio, na pasta `jbr/bin`):

```
keytool -genkeypair -v -keystore lance-upload.jks -alias lance -keyalg RSA -keysize 2048 -validity 10000
```

- Guarde o arquivo `lance-upload.jks` e as senhas num lugar seguro (não no
  repositório, não no chat).
- Converta para texto: `base64 -w0 lance-upload.jks > lance-upload.txt`
  (no Windows: `certutil -encode lance-upload.jks lance-upload.txt` e apague a
  primeira e a última linha).
- No GitHub: **Settings → Secrets and variables → Actions → New repository
  secret**, crie os 4:
  - `ANDROID_UPLOAD_KEYSTORE_BASE64`: conteúdo do `lance-upload.txt`
  - `ANDROID_UPLOAD_STORE_PASSWORD`: senha do arquivo
  - `ANDROID_UPLOAD_KEY_ALIAS`: `lance`
  - `ANDROID_UPLOAD_KEY_PASSWORD`: senha da chave
- O Google Play guarda a chave final ("Assinatura de apps do Google Play"). Se a
  chave de envio for perdida, dá para pedir outra ao Google.

### 4. Site no Cloudflare Pages (15 min)

- Cloudflare → **Workers & Pages → Create → Pages → Connect to Git**, escolha o
  repositório `Lance`, pasta de saída `site`, sem comando de build.
- O endereço fica algo como `https://lance.pages.dev`. Com domínio do
  registro.br, ligue em **Custom domains**.
- Coloque o endereço em `mobile/app.json` → `extra.siteUrl`.
- Links que o Play vai pedir:
  - Política: `…/privacidade.html`
  - Excluir conta: `…/excluir-conta.html`

### 5. Gerar o `.aab`

- GitHub → **Actions → Android (Google Play) → Run workflow** (ou crie a tag
  `v1.0.0`). Em ~25 min o arquivo `lance-aab` aparece no fim da página do run.

### 6. Ficha da loja (Play Console → Presença na loja)

- **Nome** (até 30): `Lance: grave e corte o jogo`
- **Descrição curta** (até 80): `Grave o jogo com placar, corte o lance com um toque e faça live no YouTube.`
- **Descrição completa**:

```
O Lance transforma o celular numa câmera de transmissão para o seu jogo.

GRAVE COM PLACAR
Placar, tempo e nome dos times aparecem no vídeo. Futebol, futsal, society, vôlei, basquete e mais.

CORTE O LANCE NA HORA
Saiu o gol? Toque em CORTAR e os últimos 30 segundos viram um vídeo pronto para mandar no WhatsApp. Esqueceu? Use "Perdi o lance" e volte alguns minutos.

AO VIVO (PRO)
Faça live no YouTube, Instagram ou Facebook com o placar na tela, tela de abertura e de intervalo. Se a internet cair, a gravação no celular continua.

SEM TIRAR O OLHO DO JOGO (PRO)
Corte pela voz ("Corta!"), pelo botão de volume ou por um controle Bluetooth.

O JOGO INTEIRO SALVO
Ao encerrar, o jogo inteiro (com o intervalo e a sua narração) fica salvo, junto com os melhores momentos.

GRÁTIS PARA COMEÇAR
Grave e corte de graça. Quem grava ganha 7 dias de Pro, sem cartão.
```

- **Imagens**: ícone `store/icon-512.png`, destaque `store/feature-graphic.png`,
  e de 4 a 8 prints do celular (tela inicial, gravação com placar, corte pronto,
  página do jogo, planos). Tire no seu celular com o app de verdade.
- **Categoria**: Esportes. **E-mail de contato**: o do passo 1.

### 7. Formulários do Play Console (Conteúdo do app)

- **Política de privacidade**: link do passo 4.
- **Acesso ao app**: "Todas as funcionalidades estão disponíveis sem acesso
  especial" não serve, porque precisa de conta. Informe uma conta de teste para
  o revisor (crie uma no app com um e-mail seu e mande o e-mail e a senha).
- **Anúncios**: não tem anúncios.
- **Classificação do conteúdo**: questionário IARC, categoria "Utilitário/
  Produtividade/Outro". Sem violência, sem conteúdo sexual, sem apostas. Na
  pergunta sobre usuários interagirem ou compartilharem conteúdo, responda
  **sim** (a pessoa transmite e compartilha vídeos).
- **Público-alvo**: 18 anos ou mais (evita as regras de apps para crianças).
- **Segurança dos dados** (enquanto as contas ficam só no celular):
  - Dados coletados: nenhum sai do celular para o Lance. Vídeo e áudio vão para
    o YouTube, Instagram ou Facebook **por ação da pessoa** (isso não conta como
    compartilhamento, mas descreva na política).
  - Quando ligar o Supabase (passo 8), atualize: **Nome, E-mail, Outros IDs
    (CPF em hash)**, finalidade "Gerenciamento da conta" e "Prevenção de
    fraudes"; criptografados em trânsito; a pessoa pode pedir exclusão.
- **Serviço em primeiro plano**: declare os tipos **camera** e **microphone**,
  uso "gravar e transmitir o jogo com o app em segundo plano, iniciado pela
  pessoa". O Play pede um vídeo curto mostrando: começar a gravar, sair do app,
  a notificação "Gravando o jogo" com o botão CORTAR.
- **Permissão de fotos e vídeos** (READ_MEDIA_VIDEO): o app usa para salvar
  o jogo e os cortes na galeria (álbum "Lance"). Se o Play recusar, me avise
  que troco por um jeito que não pede essa permissão.

### 8. Supabase e Cloudflare R2 (quando quiser as contas na nuvem)

- Supabase (região São Paulo): me mande a **Project URL** e a **anon key**.
  A `service_role` vai só em secret do GitHub, nunca no chat ou no app.
- Cloudflare R2: crie o bucket `lance-cortes`; as chaves vão em secrets.
- Com isso eu ligo: contas no Supabase Auth, teste grátis checado no servidor
  (vale em qualquer celular), link público do jogo para a torcida e cortes
  compartilhados com prazo para expirar.

### 9. Google Play Billing (para cobrar o Pro)

- Play Console → **Monetizar → Produtos → Assinaturas**: crie `pro_month`
  (R$ 19,90/mês) e `pro_year` (R$ 179/ano). Precisa de **perfil de pagamentos**
  (conta bancária) no Play Console.
- Me avise quando criar: eu ligo a compra no app e a confirmação no servidor
  (Supabase Edge Function), e o "Assinatura em breve" vira a compra de verdade.
- O Google fica com 15% das assinaturas.

### 10. Teste fechado → produção

1. Play Console → **Testes → Teste fechado**: suba o `.aab`, adicione os 12
   e-mails e mande o link de participação.
2. Depois de 14 dias com 12 pessoas, peça acesso à produção (o Google faz
   algumas perguntas sobre o teste).
3. Publique em produção começando com 20% das pessoas, e aumente se não houver
   problemas.

## Antes de cada atualização

- Rode o workflow "Android (Google Play)" de novo: o `versionCode` sobe sozinho.
- Se mudar a política, atualize `LEGAL_UPDATED` em `src/lib/legal.ts` e rode
  `npm run site`.
