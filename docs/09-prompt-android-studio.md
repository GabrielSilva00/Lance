# 9. Prompt para o assistente de IA no Android Studio

Copie o bloco abaixo inteiro e cole no assistente de IA que você usa no PC (Gemini no Android Studio, Claude Code, Cursor etc.).

**Abra o repositório inteiro (`Lance/`), não só `mobile/android`.** Parte do trabalho é em TypeScript (`mobile/src`), fora do projeto Android. No Android Studio, a pasta `mobile/android` é a que compila; o código nativo do Lance aparece como o módulo `lance-camera`.

---

```text
Você vai continuar o desenvolvimento do app "Lance" (React Native + Expo SDK 58, Android).
Repositório: raiz "Lance/". Leia antes: README.md, docs/07-android-studio.md e
docs/08-live-youtube-instagram.md. Responda e escreva textos de interface em português do Brasil.

## Contexto do app
App para gravar jogos amadores com o celular. Um botão CORTAR salva os últimos 15/30/45/60 s
e publica o corte no canal de quem grava. Quem grava escolhe por jogo: formato do vídeo
(deitado/em pé) e o que aparece desenhado no vídeo (placar e/ou tempo de jogo, ou nada).
Quem assiste nunca edita o placar.

## Estrutura que importa
- mobile/src/native/LanceCamera.ts: CONTRATO JS do módulo nativo. Não quebre as assinaturas
  existentes; se precisar de algo novo, acrescente (e atualize o SimulatedCamera do mesmo arquivo).
- mobile/src/state/useRecorder.ts: orquestra câmera, buffer, fila de toques, live e placar.
- mobile/src/app/game/[id]/record.tsx: tela da câmera (layout em pé/deitado, ajustes ⚙).
- mobile/modules/lance-camera/android/: módulo nativo Kotlin (Expo Modules API):
  - LanceCameraModule.kt: definição do módulo (Name, Events, Constant, AsyncFunction, View).
  - CaptureSession.kt: CameraX (Preview + VideoCapture + OverlayEffect), grava pedaços MP4 de
    4 s, emite "onSegment"; flushSegment() fecha o pedaço atual (usado no CORTAR).
  - ScoreOverlay.kt: desenha placar/tempo no vídeo (respeita showScore/showClock).
  - Mp4Concat.kt: junta pedaços MP4 sem recodificar (MediaExtractor + MediaMuxer).
  - LanceCameraView.kt + CameraRegistry.kt: PreviewView e ligação sessão ↔ preview.
- A pasta mobile/android é GERADA (npx expo prebuild --platform android). NÃO edite à mão:
  mudanças nativas vão em mobile/modules/lance-camera/android ou em app.json/config plugins.
- Backend (para testar): cd backend && npm install && npm run dev (mostra o endereço p/ o app).

## Regras
- Depois de mudar app.json ou instalar pacote nativo: npx expo prebuild --platform android.
- Pacotes Expo: use as versões de node_modules/expo/bundledNativeModules.json.
- Rode antes de terminar cada etapa: (mobile) npm run typecheck && npm test;
  (backend) npm test; e compile o app (variante release) no Android Studio.
- Chaves de transmissão (stream keys) são segredo: guardar só no celular com expo-secure-store,
  nunca enviar ao backend, nunca logar, nunca commitar.
- Commits pequenos, mensagem em português explicando o porquê.

## Tarefas (nesta ordem; só avance quando a anterior estiver compilando e testada no aparelho)

### 1. Build verde e câmera funcionando
O código CameraX foi escrito sem conseguir compilar (rede bloqueada). Compile a variante release
e corrija o que falhar em mobile/modules/lance-camera/android (APIs do CameraX 1.4.x:
OverlayEffect, Frame.rotationDegrees, Recorder/PendingRecording, VideoRecordEvent.Finalize).
Se a versão 1.4.2 não resolver, use a última estável do CameraX.
Aceite quando, num celular real:
- a tela da câmera mostra a imagem e trava no formato do jogo (em pé/deitado);
- o placar e o tempo aparecem desenhados no vídeo, no canto superior direito e em pé no vídeo
  final, e somem quando desligados no ⚙;
- o selo de buffer sobe de 4 em 4 s; os arquivos seg-*.mp4 aparecem e os antigos são apagados
  só quando o buffer circular manda;
- CORTAR depois de 35 s gera um MP4 de ~30 s (±1 s), com áudio, na orientação certa, que
  chega ao servidor e aparece no canal;
- gravar 60 min seguidos não trava nem perde pedaços (anote quantos ms se perdem entre pedaços).

### 2. Live por RTMP/RTMPS (YouTube, Facebook, Instagram, servidor próprio)
Hoje supportsLive = false e startLive rejeita. Implemente a live sem perder a gravação local.
Recomendação: biblioteca RootEncoder (com.github.pedroSG94.RootEncoder, via jitpack; o
build.gradle raiz gerado pelo Expo já inclui jitpack). Avalie e escolha UMA abordagem,
explicando o motivo num comentário no topo de CaptureSession.kt:
  a) RootEncoder com fonte CameraX (módulo extra-sources, se existir na versão), mantendo a
     gravação em pedaços; ou
  b) migrar a captura para o pipeline do RootEncoder (Camera2 + filtro de overlay para o placar
     + startRecord/stopRecord em rotação de 4 s com requestKeyframe + startStream).
Requisitos:
- startLive(url, bitrateKbps) aceita rtmp:// e rtmps://; URL e chave chegam juntas (url/chave).
- Eventos "onLiveState": connecting → live → reconnecting → live / stopped, com uplinkKbps.
- Reconexão automática com backoff; queda de internet NUNCA interrompe a gravação local.
- setLiveBitrate(kbps) ajusta o bitrate (o JS já chama a cada 5 s com base na rede).
- Live em pé ou deitado, conforme o jogo; o placar sai na live igual à gravação.
- Constant supportsLive = true quando funcionar.
- "Encerrar → Salvar na galeria" junta todos os pedaços (mobile/src/state/fullRecording.ts):
  com a live ligada isso também precisa funcionar (a gravação local continua em pedaços).
Aceite: live de 30 min no YouTube (deitado) e 10 min no Instagram (em pé), ligando e
desligando o Wi-Fi 3 vezes; a live volta sozinha, os cortes continuam saindo.

### 3. Tela "Onde transmitir"
- O jogo já tem o campo mode: 'record' (Só gravar) | 'live' (Gravar e transmitir), escolhido em
  mobile/src/app/game/new.tsx. Quando mode = 'live', mostre a seção "Onde transmitir" com opções
  YouTube, Facebook, Instagram, Outro (RTMP). Para cada plataforma, campos "URL do servidor"
  (com padrão: YouTube rtmp://a.rtmp.youtube.com/live2, Facebook
  rtmps://live-api-s.facebook.com:443/rtmp/) e "Chave de transmissão" (campo de senha).
- Salvar destino + chave com expo-secure-store por plataforma (YouTube/Facebook reutilizam a
  chave; Instagram pede chave nova a cada live — avisar na tela).
- Na tela da câmera, "Iniciar live" usa o destino do jogo (useRecorder.startLive hoje usa
  game.ingest.rtmpUrl do servidor próprio; troque para o destino escolhido).
- Textos de ajuda curtos: onde achar a chave em cada plataforma e requisitos
  (YouTube: live ativada, até 24 h na 1ª vez; Instagram: conta profissional, ~1 h por live).

### 4. Gravar com a tela bloqueada
Foreground service (tipo camera|microphone) com notificação "Lance gravando", para o Android
não matar a gravação/live em segundo plano. Declare via config plugin (não edite mobile/android
à mão) e peça a permissão de notificação no Android 13+.

### 5. Revisão final
- Teste em pelo menos 2 aparelhos (um intermediário, ex.: Galaxy A / Moto G).
- Meça e anote em docs/07-android-studio.md: tempo toque→corte no canal, temperatura/bateria
  após 30 min, perda entre pedaços.
- Atualize README.md ("O que ainda falta") e docs/08 com o que foi entregue.

Ao terminar cada tarefa, me mostre: o que mudou, como testei no aparelho e o que ficou pendente.
```
