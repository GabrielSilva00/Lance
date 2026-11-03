# Lance

App para gravar e transmitir ao vivo jogos amadores, semiprofissionais e de base (futsal, society, várzea, vôlei, basquete…). **Um toque no botão salva os últimos 30 segundos** e publica o corte no canal do gravador. Qualquer pessoa assiste e baixa o corte pelo link do WhatsApp, sem criar conta.

## Documentação do plano

| | |
|---|---|
| [0. Suposições e perguntas](docs/00-suposicoes-e-perguntas.md) | o que foi assumido e as 5 decisões em aberto |
| [1. Arquitetura](docs/01-arquitetura.md) | diagrama, **fluxo do corte de 30 s**, orçamento de tempo, confiabilidade |
| [2. Modelo de dados](docs/02-modelo-de-dados.md) | tabelas atuais e das próximas fases |
| [3. API](docs/03-api.md) | endpoints (implementados e planejados) |
| [4. Telas](docs/04-telas.md) | mapa de telas e layout da câmera |
| [5. Fases](docs/05-plano-de-fases.md) | MVP → fase 2 → fase 3, com critérios de aceite e riscos |
| [6. Publicar](docs/06-deploy.md) | **demo na Vercel pelo celular** e opções para o sistema completo |
| [7. Android Studio](docs/07-android-studio.md) | **rodar o app no celular Android**: câmera, placar e CORTAR de verdade |
| [8. Live no YouTube/Instagram](docs/08-live-youtube-instagram.md) | o que cada plataforma exige e como o Lance vai transmitir direto para elas |
| [9. Prompt para o Android Studio](docs/09-prompt-android-studio.md) | **prompt pronto** para o assistente de IA terminar o que falta no Android |
| [10. Divulgação e planos](docs/10-estrategia-divulgacao.md) | para quem é, os 3 planos e como divulgar em 3 passos |
| [11. Planos e Pix](docs/11-pagamentos-pix.md) | limites do grátis, Pro, jogo avulso e como ligar o Mercado Pago |

## Testar agora (só com o celular)

Publique a demonstração na Vercel seguindo [docs/06-deploy.md](docs/06-deploy.md): importe o repositório e toque em *Deploy*. Você recebe uma live de teste sempre no ar com o botão **CORTAR**: o corte dos 30 s que você viu fica pronto em 1 a 3 s, com download do MP4 e envio pelo WhatsApp. Em `/demo/gravar` está o **modo gravador**: a câmera do celular com CORTAR, marcações, placar e cronômetro na tela enquanto grava.

## Estrutura

```
backend/   API (Fastify), worker de cortes (FFmpeg), páginas web do espectador
  src/domain/      lógica pura: janela do corte, HLS/PDT, placar, títulos, agrupamento
  src/jobs/        fila (memória/Postgres) e worker de cortes
  src/routes/      API REST, webhooks do MediaMTX, arquivos locais
  src/web/         páginas /j (jogo), /k (corte), /c (canal)
  src/demo/        modo demonstração: live virtual (fMP4 em loop) + botão CORTAR, e modo gravador (câmera no navegador)
  src/vercel.ts    entrada da função da Vercel (só a demonstração)
  demo-assets/     fragmentos da live de teste e marca d'água (gerados por scripts/gen-demo-assets.sh)
  migrations/      SQL
mobile/    App Expo (SDK 58, expo-router)
  src/app/         telas
  src/lib/         lógica pura testada: buffer circular, fila de toques, relógio, saúde
  src/state/       sessão e orquestração da gravação (useRecorder)
  src/native/      contrato do módulo nativo + simulador
  modules/lance-camera/   módulo nativo local (Kotlin/Swift), em esqueleto
infra/     configuração do MediaMTX
docker-compose.yml        Postgres + MinIO + MediaMTX + API + worker
vercel.json               build da demonstração para a Vercel
```

## Como rodar

### Backend (sem dependências externas)

Requer Node 22 e FFmpeg no PATH.

```bash
cd backend
npm install
npm test           # 43 testes: domínio, fluxo completo com FFmpeg real e demonstração
npm run dev        # http://localhost:8080 — dados em memória, arquivos em .data/
DEMO_MODE=true npm run dev   # + live de teste com botão CORTAR em /demo
```

Rodando os testes também contra Postgres:

```bash
TEST_DATABASE_URL=postgres://usuario@localhost:5432/banco npm test   # ATENÇÃO: apaga o schema public
```

### Ambiente completo (Docker)

```bash
docker compose up --build
# API e páginas: http://localhost:8080   HLS: http://localhost:8888   MinIO: http://localhost:9001
```

Para simular um celular transmitindo (use a `rtmpUrl` devolvida em `POST /v1/games`):

```bash
ffmpeg -re -f lavfi -i testsrc2=size=1280x720:rate=30 -f lavfi -i sine \
  -c:v libx264 -preset veryfast -g 30 -c:a aac -f flv "rtmp://localhost:1935/g/<id>?user=lance&pass=<streamKey>"
```

### App (Android)

Passo a passo completo em [docs/07-android-studio.md](docs/07-android-studio.md). Resumo:

```bash
cd backend && npm install && npm run dev      # mostra o endereço para usar no app
cd mobile && npm install && npx expo prebuild --platform android
# Android Studio → File → Open → mobile/android → variante "release" → Run
```

```bash
cd mobile
npm test               # testes da lógica do app
npm run typecheck
```

No app, o endereço do servidor é configurado na própria tela de login (campo **Servidor**).

## Variáveis de ambiente (backend)

| Variável | Padrão | |
|---|---|---|
| `DATABASE_URL` | — | sem ela, os dados ficam em memória |
| `PUBLIC_BASE_URL` | `http://localhost:8080` | links de compartilhamento |
| `AUTH_SECRET` | dev | **troque em produção** |
| `DEV_OTP` | `true` fora de produção | devolve o código na resposta |
| `S3_BUCKET`, `S3_ENDPOINT`, `S3_PUBLIC_ENDPOINT`, `S3_REGION`, `S3_FORCE_PATH_STYLE` | — | sem bucket, usa o disco local |
| `HLS_INTERNAL_BASE_URL` / `HLS_PUBLIC_BASE_URL` | `http://localhost:8888` | de onde o worker lê o HLS e de onde o espectador assiste |
| `RTMP_BASE_URL`, `SRT_BASE_URL` | localhost | URLs de ingestão devolvidas ao app |
| `INGEST_DELAY_MS` / `POST_ROLL_MS` | `1000` / `1000` | ajuste fino da janela do corte |
| `WAIT_FOR_SEGMENTS_MS` | `15000` | quanto o worker espera o fim da janela ser publicado |
| `MEDIA_HOOK_SECRET` | dev | segredo dos webhooks do MediaMTX |
| `ROLE` | `all` | `api`, `worker` ou `all` |
| `DEMO_MODE` | `false` | liga `/demo` (live de teste + botão CORTAR) |

## Status da fase 1 e o que ainda falta

**Pronto e testado**

- API completa do MVP: login por código, canal, jogos, placar, cortes, download e privacidade com PIN.
- Corte a partir da live: lê a playlist HLS com PDT, seleciona os segmentos, corta com FFmpeg, aplica marca d'água, gera miniatura e publica. Teste ponta a ponta com HLS real: **30 s ± 0,5 s, processados em cerca de 3,2 s**.
- Corte pelo aparelho, para quando não há live: upload assinado, depois o servidor fica com os últimos N segundos exatos.
- Idempotência do toque, fila de jobs durável no Postgres e a camada de dados validada contra um Postgres real.
- Páginas web do espectador, com download em até 3 toques e prévia no WhatsApp.
- Lógica do app: buffer circular, fila de toques offline, sincronização de relógio, política de calor, bateria e rede, placar.
- Telas do app (login, início com "Gravar agora", novo jogo, câmera, canal, corte), com typecheck limpo e o bundle Android compilando.

**Falta (em ordem de prioridade)**

1. **Módulo nativo de câmera** (`mobile/modules/lance-camera`): no **Android** já há captura (CameraX), placar desenhado no vídeo, gravação em pedaços de 4 s, junção dos pedaços no celular e estado térmico. Ainda não foi compilado nem testado em aparelho (veja docs/07). Faltam a **live RTMP/SRT** com ABR e reconexão, o foreground service (gravar com a tela bloqueada) e todo o **iOS**.
2. Validar o docker-compose e o MediaMTX de ponta a ponta. O Docker não estava disponível no ambiente em que este código foi escrito; confirmar que `hlsVariant: mpegts` emite `EXT-X-PROGRAM-DATE-TIME` e calibrar `INGEST_DELAY_MS`.
3. Envio do código por SMS ou WhatsApp (hoje só aparece no log ou volta em `devCode`) e rate limit no login e nos cortes.
4. Checklist pré-jogo completo (teste de live de 30 s) e permissões de câmera e microfone com mensagens próprias.
5. Retenção (job que apaga cortes com mais de 12 meses), denúncia e remoção a pedido (LGPD).
6. Observabilidade: métrica de `tapToReadyMs` (p50/p90), alertas de fila e de falhas do worker.
7. CI (GitHub Actions rodando `npm test` nos dois pacotes, com Postgres e FFmpeg).
