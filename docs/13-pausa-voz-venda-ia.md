# 13. Pausa, voz, tutorial, escudos, venda de cortes e IA

## No app

| Recurso | Onde | Como funciona |
|---|---|---|
| **Primeiro acesso** | abre sozinho depois do login | Passo a passo de cada botão, com desenho e explicação. Nos opcionais (marcações, "Perdi o lance", voz, botão de volume) a pessoa liga ou deixa desligado. No fim: "na gravação fica só o essencial; o resto você liga em Ajustes". |
| **Como usar** | tela inicial → "Como usar cada botão" e Ajustes da gravação | Rever a explicação de um recurso específico, ligando ou desligando ali mesmo. |
| **Tela de gravação** | — | Só o essencial: tempo de gravação, Pausar, Ajustes, Encerrar, placar compacto e CORTAR. Toque no número = gol, segure = tira. Os outros botões aparecem só se ligados em Ajustes → Botões na tela. |
| **Comando de voz "Corta!"** | Ajustes → Botões na tela | Android 13 ou mais novo. O áudio da própria gravação é repassado ao reconhecimento de voz do Android (o microfone não pode ser usado por dois ao mesmo tempo). Funciona offline quando o celular tem português baixado; senão usa o reconhecimento do Google. |
| **Pausar** | ⏸ no topo da gravação | A live mostra a tela de intervalo (imagem escolhida ou fundo do Lance, título e placar) e toca música do celular, o som ambiente ou silêncio. O vídeo do jogo pula esse trecho. |
| **Escudos** | Ajustes → Escudo | Imagem da galeria no placar da tela e do vídeo, lembrada pelo nome do time. |

## No servidor

### Venda de cortes (Pro)

- Ligar: no app, Cortes → "Vender cortes" e escolher o preço (R$ 3, 5, 8 ou 10). API: `PATCH /v1/me/channel { sellClips, clipPriceCents }`.
- Cada corte ganha uma **prévia** (360p, borrada, "PRÉVIA · LANCE" na tela inteira) e o preço. Quem assiste vê só a prévia; o download pede o Pix (`POST /v1/clips/:id/purchase`, sem conta). Quem paga recebe um token que libera o download.
- O Lance fica com **20%** (`CLIP_SALE_FEE_PCT` em `backend/src/domain/plans.ts`). `GET /v1/me/sales` mostra vendas e o saldo de quem gravou.
- **Repasse:** por enquanto manual (Pix para o dono do canal). Para automatizar, o caminho é o "split de pagamentos" do Mercado Pago (marketplace), que exige cadastro de cada vendedor.

### Achar os lances de um jogador (IA, Pro)

- `POST /v1/me/ai/find-player { photoBase64, photoType, hint?, gameId? }`. O servidor tira 3 quadros de cada corte (até 40 cortes) e manda a foto + quadros ao Claude (modelo `claude-opus-5-5`, com fallback automático se recusar).
- Compara uniforme, número, acessórios e porte, **não o rosto**. A foto não é guardada.
- Ligar no servidor: variável `ANTHROPIC_API_KEY` (e opcional `AI_MODEL`). Sem a chave, a rota responde 503 e o app avisa.
- Custo: cada busca manda até ~120 imagens; acompanhe no console da Anthropic.
