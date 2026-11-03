# 7. Testar no Android (Android Studio)

O que funciona no Android nesta versão:

- **Câmera de verdade** (RootEncoder) com o **placar desenhado no vídeo**.
- **Live** para YouTube, Instagram, Facebook ou qualquer servidor RTMP/RTMPS, ao mesmo tempo que grava e corta.
- **Gravação contínua no celular** em pedaços de 4 s.
- **CORTAR** e as marcações (Gol, Defesa, Falta, Jogada): o app fecha o pedaço atual, junta os últimos segundos no próprio celular e envia ao servidor, que corta os 30 s exatos e publica no canal.
- **Corte salvo mesmo sem internet**: ele fica no celular, a fila envia quando a rede volta e dá para compartilhar o arquivo antes disso.
- Login, jogos, canal, página do corte, baixar e compartilhar.

Durante a live os cortes continuam saindo do celular; quem assiste no YouTube/Instagram só assiste.

> Este código nativo não pôde ser compilado no ambiente onde foi escrito, porque o Android SDK e o repositório do Google estavam bloqueados por rede. Os arquivos que usam só APIs do Android foram checados com o compilador Kotlin; a parte do RootEncoder é compilada no GitHub Actions. Se o build falhar, copie o erro da aba **Build** do Android Studio e me mande.

## Jeito mais rápido: APK pronto, sem servidor

1. No celular, baixe o APK mais recente em https://github.com/GabrielSilva00/Lance/releases/tag/apk-teste. Ele é gerado sozinho a cada mudança.
2. Instale e permita "instalar apps de fontes desconhecidas" quando o Android pedir.
3. Abra o app, digite seu nome e toque em **Começar sem servidor**.
4. Grave, corte e abra os cortes em **Meus cortes**: **Compartilhar** (WhatsApp, Instagram) ou **Salvar na galeria**. Ao encerrar, o jogo inteiro pode ir para a galeria.

Nesse modo, tudo fica no celular: não há canal público, link de corte, plano nem Pix. Para isso, use o servidor (passos abaixo).

## 1. Pré-requisitos no PC

- **Node.js 22 LTS** (https://nodejs.org).
- **Android Studio** atualizado. No *SDK Manager*, instale o **Android SDK Platform 37** e o **Build-Tools 37**. O Android Studio costuma oferecer isso sozinho no primeiro *sync*.
- **Git**.
- Um celular Android 7 ou mais novo, com **Depuração USB** ligada: em *Configurações → Sobre o telefone*, toque 7 vezes em *Número da versão*; depois, em *Opções do desenvolvedor*, ligue *Depuração USB*.
- PC e celular na **mesma rede Wi-Fi**.

## 2. Baixar o projeto

```bash
git clone https://github.com/GabrielSilva00/Lance.git
cd Lance
git checkout claude/sports-recording-live-app-n4xrw3
```

## 3. Ligar o servidor (no PC)

```bash
cd backend
npm install
npm run dev
```

O terminal mostra algo como:

```
  Lance rodando. No app, use o servidor: http://192.168.0.15:8080
```

Anote esse endereço e deixe o terminal aberto. Os dados ficam na memória, então somem quando o servidor para; para testar, isso basta. O FFmpeg vem junto pelo npm, não precisa instalar.

**Windows:** na primeira vez, o Firewall pergunta se o Node pode usar a rede. Marque **Redes privadas** e permita.

## 4. Gerar o projeto Android

Em outro terminal:

```bash
cd mobile
npm install
npx expo prebuild --platform android
```

Isso cria a pasta `mobile/android`, o projeto que o Android Studio abre. Ela não vai para o Git porque é gerada a partir do `app.json`. Rode o `prebuild` de novo sempre que mudar o `app.json` ou instalar pacote nativo.

## 5. Abrir no Android Studio e instalar no celular

1. **File → Open** e escolha a pasta **`mobile/android`** (não a raiz do repositório).
2. Espere o **Gradle sync** terminar. A primeira vez demora, porque baixa tudo.
   - Se aparecer erro com `node`, o Android Studio não está achando o Node. No macOS, abra o Android Studio pelo terminal com `open -a "Android Studio" mobile/android`. No Windows, reinicie o PC depois de instalar o Node.
3. Conecte o celular no USB e aceite a "depuração USB" na tela dele.
4. Em **Build → Select Build Variant**, troque `app` para **release**. Assim o JavaScript vai dentro do APK e o app funciona sem nada mais rodando no PC (só o servidor do passo 3).
5. Clique em **Run ▶**.

> Para desenvolver com recarga automática, use a variante **debug** e rode `npx expo start` dentro de `mobile` antes do Run. Com o cabo, rode também `adb reverse tcp:8081 tcp:8081`.

## 6. Testar

1. Na tela **Entrar**, em **Servidor**, digite o endereço do passo 3 e toque em **Testar conexão**.
2. Digite seu nome e celular ou e-mail e toque em **Receber código**. Em modo de teste o código já vem preenchido; toque em **Entrar**.
3. Toque em **Novo jogo com times** e escolha:
   - **Tipo:** *Só gravar* (gravação normal, sem live) ou *Gravar e transmitir*. Em *Gravar e transmitir*, escolha a plataforma e cole a chave (veja o doc 08).
   - **Formato do vídeo:** *Deitado* ou *Em pé*. A tela da câmera trava nesse formato.
   - **O que aparece no vídeo:** *Placar* e/ou *Tempo de jogo*. Desligando os dois, o vídeo sai limpo.
   - Depois disso, **Gravar agora** usa as mesmas escolhas.
4. Permita câmera e microfone e grave pelo menos 30 s. Confira:
   - o placar desenhado na imagem (canto superior direito), que muda quando você toca em **+**;
   - o cronômetro (▶) e a troca de tempo;
   - o botão **⚙ (ajustes)**, que liga e desliga placar e tempo durante a gravação. A página de quem assiste também muda;
   - o selo do buffer subindo de 4 em 4 s.
5. Toque em **CORTAR** ou numa marcação (**Gol**, **Defesa**, **Falta**, **Jogada**). A tela pisca, o celular vibra e aparece o aviso "Lance salvo · enviando". Na faixa de baixo aparece `… salvando` e depois `✓ Gol • Casa 1 x 0 Visitante • 1'`.
   - Tocar no corte pronto abre o vídeo, com **Baixar e compartilhar**.
   - Se a internet cair, o corte fica no celular; tocar nele abre o compartilhamento do arquivo local.
6. Toque no botão vermelho **■ (Encerrar)** e escolha **Salvar na galeria**. O jogo inteiro vira um único vídeo no álbum **"Lance"** da galeria. *Descartar vídeo* apaga a gravação, mas mantém os cortes.
7. No navegador do celular, abra `http://<endereço-do-servidor>/c/<seu @>` para ver o canal público com os cortes.

## Problemas comuns

| Sintoma | O que fazer |
|---|---|
| "Sem conexão com o servidor" | Confira se o servidor está rodando, se o endereço é o que ele mostrou e se o celular está no mesmo Wi-Fi. No Windows, libere o Node no Firewall. |
| Tela preta na câmera | Confira as permissões em *Configurações → Apps → Lance → Permissões*. Feche e abra a tela de gravação. |
| "ainda não há gravação suficiente" | O primeiro pedaço leva 4 s para fechar; espere alguns segundos depois de abrir a câmera. |
| Erro de build no Android Studio | Copie a mensagem da aba **Build** e me envie. |
| Mudou o `app.json` e nada aconteceu | Rode `npx expo prebuild --platform android` de novo e faça um novo Run. |
