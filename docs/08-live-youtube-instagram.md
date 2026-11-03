# 8. Live direto no YouTube, Instagram e Facebook

**Dá para fazer.** As três plataformas aceitam transmissão de um app externo pelo protocolo **RTMP/RTMPS** com uma **chave de transmissão** (*stream key*). O Lance envia o vídeo do celular direto para lá. Quem assiste usa o app do YouTube ou do Instagram e **não tem como mexer no placar**: o placar e o tempo vão desenhados no vídeo, e só quem grava liga, desliga e atualiza.

Os cortes continuam funcionando: saem do buffer do próprio celular, como já acontece hoje sem live.

## O que cada plataforma exige (pesquisa de novembro de 2026)

| Plataforma | Funciona? | O que quem grava precisa | Observações |
|---|---|---|---|
| **YouTube** | ✅ Melhor opção | Canal verificado e live ativada no YouTube Studio (a primeira ativação leva **até 24 h**). Copiar a **URL do servidor** e a **chave** no *Live Control Room → Configurações da transmissão*. | A chave padrão é **fixa**: configura uma vez e usa em todos os jogos. O mínimo de 50 inscritos vale só para a live pelo app do YouTube, não para transmissão por chave. Aceita deitado e em pé. |
| **Facebook** | ✅ | Live Producer → chave de transmissão; dá para ligar a **chave persistente**. | Usa **RTMPS** (com TLS). A chave de uma Página não funciona em outra. |
| **Instagram** | ⚠️ Com limitações | Conta **profissional** (Criador ou Empresa) com acesso ao **Live Producer**. A chave é gerada no computador (instagram.com) e **muda a cada live**. | Lives de **cerca de 1 hora** no máximo. É vertical: use o formato **em pé**. Precisa clicar em "Ir ao vivo" no Live Producer depois que o vídeo chegar. |
| **TikTok** | ❌ Para a maioria | Chave liberada só para algumas contas (em geral 18+, cerca de 1.000 seguidores, a critério do TikTok). | Não dá para prometer para todos os usuários. |

Fontes: [YouTube Help: transmitir em várias plataformas](https://support.google.com/youtube/answer/16404722?hl=en) · [Restream: chave do YouTube](https://restream.io/learn/platforms/how-to-find-youtube-stream-key/) · [Upstream: rtmp://a.rtmp.youtube.com/live2](https://upstream.so/blog/what-is-rtmp-a-rtmp-youtube-com-live2/) · [OneStream: chave do YouTube 2026](https://onestream.live/blog/how-to-find-youtube-stream-key/) · [StreamYard: Instagram Live por software](https://streamyard.com/blog/streaming-software-for-instagram-live) · [Restream: chave do Instagram](https://restream.io/learn/platforms/how-to-find-instagram-stream-key/) · [PRISM: Instagram via RTMP](https://guide.prismlive.com/desktop/guides/streaming/rtmp-streaming/connecting-instagram-via-rtmp-presets) · [Castr: Facebook](https://docs.castr.com/en/articles/2291811-connect-and-stream-to-facebook-using-server-and-key-from-castr) · [PRISM: Facebook via RTMP](https://guide.prismlive.com/mobile/guides/streaming/rtmp/connecting-facebook-via-rtmp) · [Restream: TikTok](https://support.restream.io/en/articles/6721574-stream-to-tiktok) · [Riverside: TikTok](https://support.riverside.com/hc/en-us/articles/27486305075485)

A maioria dessas fontes são guias de terceiros. As regras mudam, então confira nas páginas oficiais antes de lançar.

## Como usar (já está no app)

1. **YouTube:** YouTube Studio → *Criar* → *Transmitir ao vivo* → *Transmissão*. Copie a **chave**. No Lance: *Novo jogo* → *Gravar e transmitir* → *YouTube* → cole a chave (o servidor já vem preenchido). A chave fica salva no celular para os próximos jogos.
2. **Instagram:** conta profissional, no computador abra instagram.com → *Criar* → *Ao vivo*, copie **URL** e **chave**. No Lance escolha *Instagram* e o formato *Em pé*; a URL e a chave são coladas na tela da câmera ao tocar em **INICIAR LIVE** (a chave muda a cada live). Depois que o vídeo aparecer na prévia do Instagram, clique em *Ir ao vivo* lá.
3. **Facebook:** Live Producer → *Chave de transmissão* (ligue a persistente) e cole no Lance.
4. Na câmera: **INICIAR LIVE**. O selo **AO VIVO · YOUTUBE** aparece no topo. Se a internet cair o app reconecta sozinho (selo *RECONECTANDO*) e a gravação e os cortes continuam. Em *Ajustes* dá para trocar o destino.

## Como funciona no Lance

```
celular (câmera + placar no vídeo) ──RTMPS──▶ YouTube / Facebook / Instagram
        │                                       (quem assiste: só assiste)
        └── buffer no celular ──CORTAR──▶ servidor do Lance ──▶ canal + download
```

1. Na criação do jogo, um novo campo **"Onde transmitir"**: *Só gravar*, *YouTube*, *Facebook*, *Instagram* ou *Outro (RTMP)*.
2. Quem grava cola a **URL** e a **chave** uma vez (no YouTube e no Facebook a chave é fixa). A chave fica **só no celular** (armazenamento seguro) e nunca vai para o servidor do Lance.
3. **Iniciar live** na tela da câmera envia para a plataforma. Bitrate adaptativo e reconexão automática; se a internet cair, a gravação local e os cortes continuam.
4. **Várias plataformas ao mesmo tempo** (YouTube + Facebook, por exemplo) gasta o dobro da internet do celular. Para isso, o melhor é o celular mandar uma vez ao servidor do Lance, que repassa para cada plataforma (fase 2, já previsto no plano).

## O que falta para ligar

A parte nativa que envia o vídeo por RTMPS ainda não existe no Android. O caminho mais curto é a biblioteca [RootEncoder](https://github.com/pedroSG94/RootEncoder) (RTMP/RTMPS/SRT, usada por vários apps). Ela é publicada no `jitpack.io`, bloqueado no ambiente onde este código foi escrito, assim como o Android SDK (`dl.google.com`). Com esses dois domínios liberados, dá para integrar e compilar com segurança.
