# 6. Publicar

## Opção A: demonstração na Vercel (dá para fazer pelo celular)

Coloca no ar uma **live de teste sempre ligada** com o botão **CORTAR**. É o recurso principal do Lance funcionando de ponta a ponta: toque → corte dos 30 s que você viu → assistir → baixar o MP4 → mandar no WhatsApp.

### Passo a passo (navegador do celular)

1. Entre em **vercel.com** e faça login com o GitHub.
2. **Add New… → Project** e escolha o repositório **Lance** (clique em *Import*).
   - Se o GitHub pedir, autorize a Vercel a ver o repositório.
3. Na tela de configuração **não mude nada**: o `vercel.json` na raiz já define a instalação e o build. Root Directory fica `./`, Framework fica *Other*.
4. (Opcional) Em **Environment Variables**, crie `AUTH_SECRET` com um texto longo qualquer. Ele assina os links dos cortes.
5. Toque em **Deploy** e espere cerca de 1 a 2 minutos.
6. Abra a URL que a Vercel mostrar (ex.: `https://lance-xxxx.vercel.app`). Ela redireciona para `/demo`.

### Como testar

1. Espere a live de teste começar a tocar (barras coloridas com "LANCE • AO VIVO (DEMO)").
2. Se quiser, marque o placar com **+ Tigres / + Leões**.
3. Toque em **CORTAR** (ou em **Gol / Defesa / Jogada** para cortar já com a tag).
4. Em 1 a 3 s aparece "Corte pronto em X s" e a miniatura em **Seus cortes**.
5. Toque no corte e depois em **Baixar vídeo (MP4)** ou **Enviar no WhatsApp**.

Confira no vídeo baixado: o contador no canto superior esquerdo deve mostrar os 30 s que estavam na tela antes do toque.

### Testar como dono do canal (gravando)

1. Na página da demonstração toque em **📹 Sou quem grava: abrir a câmera** (ou abra `/demo/gravar`).
2. Digite os nomes dos times, escolha 15 ou 30 s e **deite o celular**.
3. Toque em **Abrir câmera e gravar** e permita câmera e microfone.
4. Enquanto grava, ficam na tela, por cima da câmera:
   - selo **● GRAVANDO** com o tempo, o tamanho do buffer e o botão **Encerrar**;
   - **placar** com +/− para cada time, **cronômetro** e troca de tempo (o placar é desenhado no vídeo);
   - o botão grande **CORTAR** e as marcações **Gol / Defesa / Falta / Jogada**, que cortam já com o título certo;
   - a faixa de **cortes recentes** (… salvando → ✓ pronto). Tocar num corte abre o vídeo com **Baixar** e **Compartilhar**, e a gravação continua por baixo.
5. O título sai automático, por exemplo `Gol • Sub-13 Azul 2 x 1 Leões • 1'`.

Como funciona: o navegador grava pedaços de 4 s e guarda só os últimos ~70 s no celular. No toque, envia os pedaços que cobrem a janela e o servidor junta, corta os últimos N segundos, aplica a marca d'água e devolve o MP4. É o caminho "corte pelo aparelho" do app.

Limites do modo gravador na demo:
- Os cortes ficam **só no seu celular** durante a sessão (não vão para um canal público, porque a demo não tem banco nem armazenamento). Baixe ou compartilhe antes de fechar a página.
- A tela precisa ficar aberta e acesa: navegadores pausam a câmera em segundo plano. O app nativo resolve isso.
- Não transmite ao vivo; a live de teste do espectador é separada.

### Como funciona (e por que cabe na Vercel)

- A "live" é **virtual**: 30 fragmentos fMP4 de 1 s (`backend/demo-assets/`) repetidos em loop e mapeados no relógio. Cada repetição é recarimbada no tempo, então qualquer instância da função gera a mesma playlist, sem processo contínuo.
- O botão envia a posição real do player (PDT do HLS). O corte é descrito por um **token assinado**, sem banco de dados.
- O MP4 é gerado na primeira vez que alguém pede, com o **mesmo pipeline do worker de produção** (playlist com PDT → seleção de segmentos → concatenação → FFmpeg), e fica em cache na CDN da Vercel.
- O FFmpeg vai junto na função (`ffmpeg-static`, cerca de 80 MB, abaixo do limite de 250 MB). Os cortes são limitados a cerca de 3 MB por causa do limite de 4,5 MB por resposta.

### Limites desta demonstração

- Só a demonstração roda na Vercel. A API completa (contas, jogos, live real do celular) precisa de um processo contínuo (worker) e do servidor RTMP/SRT, que a Vercel não oferece. Veja a opção B.
- Os cortes ficam salvos só no navegador de quem cortou (`localStorage`); os links continuam funcionando para quem receber.
- Cortes de 15 ou 30 s, sem rate limit. É uma demo, não deixe o link circulando em produção.
- O plano Hobby da Vercel é para uso não comercial.

### Validação feita antes de publicar

- `vercel build` (CLI 65.2.0) num clone limpo: build ok e saída aceita.
- A função gerada rodou localmente com o `ffmpeg-static`: corte de 30,0 s, 2,8 MB, em cerca de 1,4 s.
- Navegador Chromium emulando um Pixel 7: a live toca com cerca de 3,7 s de atraso, CORTAR → "Corte pronto em 1,6 s" → página do corte com o botão de baixar.
- Modo gravador com câmera e microfone falsos do Chromium (gravando em MP4 e em WebM), deitado e em pé: corte de 30 s pronto em cerca de 1,7 s após o toque, com placar no vídeo e título automático.
- **Ainda não validado:** a execução na infraestrutura da Vercel em si, nem o Safari no iPhone e uma câmera de verdade.

## Opção B: sistema completo (API + live real + worker)

Precisa de um serviço que rode containers e aceite portas TCP/UDP (RTMP 1935, SRT 8890), de preferência em São Paulo: Fly.io (`gru`), Railway, Render ou uma VPS com `docker compose up`. Use Postgres gerenciado (Neon ou Supabase) e Cloudflare R2 para os vídeos.

Para ligar a mesma demonstração num desses ambientes, defina `DEMO_MODE=true`. A página fica em `/demo`, ao lado da API completa.
