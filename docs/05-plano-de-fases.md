# 5. Plano de entrega em fases

Cada funcionalidade tem **critérios de aceite testáveis** e **riscos**. ✅ = coberto por teste automatizado neste repositório.

---

## Fase 1: MVP (este repositório)

**Escopo:** cadastro, gravação local com buffer, live, botão de corte do gravador, canal com cortes e download, placar simples.

### 1.1 Cadastro sem senha

- ✅ Um código de 6 dígitos expira em 10 minutos e bloqueia após 5 tentativas erradas.
- ✅ Telefone brasileiro em qualquer formato vira E.164 (`(11) 98765-4321` → `+5511987654321`).
- ✅ O primeiro login cria usuário e canal com `@handle` derivado do nome.
- Do app instalado ao primeiro corte: menos de 5 minutos (medir com 5 usuários reais).
- **Riscos:** custo de SMS (cerca de R$ 0,05 a 0,10 por envio), que pode ser reduzido com código via WhatsApp ou e-mail; abuso de envio, que pede rate limit por IP e por destino (pendente).

### 1.2 Gravação local com buffer

- ✅ No modo "só cortes", o buffer mantém exatamente os últimos N segundos e apaga o resto.
- ✅ Na gravação completa, nenhum segmento é apagado, nem com o disco cheio (o app só avisa).
- ✅ Um segmento em exportação para corte nunca é apagado (`pin`).
- ✅ O aviso de pouco espaço aparece quando sobram menos de 30 minutos de gravação.
- Uma gravação de 60 minutos com a rede caindo 5 vezes termina sem buraco no arquivo local (teste manual em aparelho).
- **Riscos:** calor (o encoder roda continuamente), espaço em disco (1080p ≈ 1 GB a cada 15 min), Android matando o app em segundo plano (pede foreground service).

### 1.3 Live

- ✅ Publicar exige a chave do jogo; uma chave errada é recusada (`401`).
- ✅ Quando o servidor de mídia fica pronto, o jogo vira `live`; a queda do sinal não encerra o jogo.
- ✅ A live usa no máximo 75% da banda medida e a gravação local continua em alta qualidade.
- ✅ Calor `serious` reduz um nível; `critical` vai para 480p24.
- Latência de ponta a ponta menor que 8 s com HLS de 1 s (medir com cronômetro filmado).
- **Riscos:** 4G de quadra com upload abaixo de 1 Mbps; custo de banda da CDN (1 h a 2,5 Mbps ≈ 1,1 GB por espectador); operação do MediaMTX.

### 1.4 Botão de corte do gravador

- ✅ O toque gera uma janela de 30 s (configurável: 15, 30, 45 ou 60) terminando no toque + atraso de ingestão + 1 s.
- ✅ O corte gerado a partir do HLS real tem 30 s ± 0,5 s.
- ✅ Reenviar o mesmo toque (`clientTapId`) não duplica o corte.
- ✅ Título automático: `Gol • Tigres 2 x 1 Leões • 2ºT 23'`.
- ✅ Sem live, o corte sai do aparelho: upload por URL assinada, depois o servidor fica com os últimos N segundos.
- ✅ A fila de toques sobrevive a reinício do app e reenvia com backoff (1 s, 2 s, 4 s … até 30 s).
- ✅ Duração inválida → `400`; live não iniciada com `source=live` → `409`.
- Do toque ao corte no canal: menos de 10 s no p90 (o log `tapToReadyMs` mede isso; no teste local o processamento leva cerca de 3,2 s).
- **Riscos:** relógio do aparelho errado (resolvido com `/v1/time`); atraso de ingestão variável, que pode deixar o corte 1 a 2 s fora (calibração por SEI na fase 2); CPU do worker em pico de fim de semana (escala horizontal, já que a fila é `SKIP LOCKED`).

### 1.5 Canal, download e página web

- ✅ Um espectador sem login abre `/k/:id` e baixa o MP4 (`Content-Disposition` com nome legível e sem acento).
- ✅ Range requests (`206`) funcionam para o `<video>` no iOS.
- ✅ A página do corte tem Open Graph (`og:video`, `og:image`) para a prévia no WhatsApp.
- ✅ Jogo privado: sem PIN → `403` na API, na página, no download e no HLS; o jogo e seus cortes não aparecem no canal público.
- ✅ Editar título e tags e apagar o corte; outro usuário recebe `404`.
- O download leva no máximo 3 toques a partir do link do jogo (2 a partir do link do corte).
- **Riscos:** custo de armazenamento (30 s ≈ 10 a 20 MB; 12 meses de retenção); cortes de menores circulando, por isso PIN e denúncia.

### 1.6 Placar simples

- ✅ O cronômetro pausa e retoma sem perder tempo; trocar o tempo zera o cronômetro.
- ✅ O minuto do jogo no toque é calculado pelo servidor a partir do placar sincronizado.
- O placar é desenhado no vídeo (live e cortes), com atualização em menos de 1 s após o toque em +.
- **Riscos:** o gravador esquece de atualizar o placar (fase 2: mesário em outro celular).

### Critérios de sucesso do MVP (validação em campo)

| Critério | Como verificar |
|---|---|
| Live de 60 min sem a gravação cair, mesmo com internet instável | Teste em quadra: modo avião 3× durante o jogo; o arquivo local tem 60 min contínuos e a live volta sozinha |
| Corte de 30 s no canal em menos de 10 s | p90 de `tapToReadyMs` em 50 cortes reais |
| Espectador assiste sem cadastro e baixa em até 3 toques | Teste com 5 familiares pelo link do WhatsApp |
| Primeiro corte em menos de 5 min após instalar | Cronometrar 5 gravadores novos |

---

## Fase 2: engajamento

| Funcionalidade | Critérios de aceite | Riscos |
|---|---|---|
| **Corte pelo espectador** | O corte reflete o que aquele espectador viu (PDT do player), com tolerância de ±1 s; cortes sobrepostos de 3 ou mais pessoas viram "lance popular"; o espectador só publica no canal se o gravador permitir | Custo de CPU (agrupar antes de cortar: um MP4 por grupo); spam (rate limit por usuário) |
| **Replay instantâneo** | Tocar em Replay coloca na live os últimos 8 s em 0,5×, que volta ao vivo sozinha; a gravação local não é afetada | Custo de CPU e calor no aparelho; a alternativa é fazer o replay no servidor |
| **Multistream** | Live simultânea em YouTube, Facebook e Instagram (RTMP de saída no MediaMTX ou em um relay); agendamento no YouTube por OAuth | Limites de cada plataforma; Instagram exige conta profissional |
| **Notificações** | Push de início de jogo, gol (marcação) e fim para quem segue; novo corte de time seguido | Excesso de notificações (agrupar e limitar) |
| **Marcação de lances** | Um toque em Gol, Falta ou Cartão cria um evento na linha do tempo e sugere corte | Erro do operador (permitir desfazer) |
| **Mesário** | Um segundo celular controla o placar por link com PIN; conflitos resolvidos por "último vence" | Dois controles ao mesmo tempo |
| **DVR e baixo consumo de dados** | Voltar até 2 h na live; perfil 360p para quem está no 4G | Armazenamento das janelas de DVR |
| **Gravação completa na nuvem** | Upload multipart retomável depois do jogo, preenchendo buracos da live | Banda e custo de armazenamento |
| **Chat, reações e enquete** | Chat moderado (lista de palavras + denúncia), "melhor lance" | Moderação e LGPD (Redis para tempo real) |

## Fase 3: escala e receita

| Funcionalidade | Critérios de aceite | Riscos |
|---|---|---|
| **Vários ângulos** | Até 4 celulares no mesmo jogo, sincronizados por PDT; o gravador troca o ângulo ao vivo; o corte usa o ângulo ativo | Sincronização (relógio + PDT); banda do local |
| **Ligas** | Tabela, artilheiros, calendário e escalações; página pública da liga | Esforço de cadastro (importar planilha) |
| **Patrocinadores** | Banner e vinheta na live e nos cortes; relatório de exibições (impressões por jogo e por corte) | Medição confiável |
| **Pix e assinatura** | Pagamento por jogo e assinatura do canal via Pix (PSP com webhook); doação ao gravador | Repasse, nota fiscal, chargeback |
| **IA de melhores momentos** | Destaques automáticos a partir de marcações, picos de áudio e cortes populares; resumo do jogo | Custo de GPU; falsos positivos |
| **Modo sem operador** | Zoom digital que segue a bola; corte por relógio ou por voz ("corta!") | Precisão; bateria |

## Riscos transversais

| Risco | Mitigação |
|---|---|
| **Bateria** | Aviso em 20% e 10%, modo economia, recomendação de power bank no checklist |
| **Aquecimento** | Leitura térmica do sistema → reduz resolução e fps automaticamente; dica de tirar a capinha e procurar sombra |
| **Rede** | Gravação local independente, fila durável de toques, ABR, reconexão automática, cortes pelo aparelho |
| **Custo de mídia** | Servidor próprio + CDN barata (R2 sem custo de saída); cortes recodificados em `veryfast`; retenção de 12 meses no plano gratuito; perfis de qualidade por plano |
| **LGPD e menores** | PIN, link não listado, aviso na criação, remoção a pedido, denúncia (fase 2), registro de consentimento (fase 2–3) |
| **Direitos** | Aviso de eventos com direitos exclusivos; detecção de música protegida (fase 3) |
