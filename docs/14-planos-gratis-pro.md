# 14 · Planos Grátis e Pro (proposta para alinhar)

Status: **implementado no app (contas guardadas no celular)**. Atualizado: live é Pro, sem jogo avulso. Os números abaixo
são uma proposta: dá para mudar em `mobile/src/state/plan.ts` sem mexer nas telas.

## Ideia

1. Toda conta nova de **quem grava** ganha **7 dias de Pro grátis**, sem cartão.
2. O teste vale **uma vez por CPF e uma vez por e-mail**.
3. Quando o teste acaba, a conta vai para o **Grátis**: o app continua
   gravando e cortando (**live só no Pro**). Nada trava no meio do jogo. O que sai são
   os recursos que fazem a transmissão parecer profissional e poupam trabalho.
4. Avisos de Pro aparecem **na hora em que a pessoa tenta usar** o recurso (com
   "Ver planos"), mais um banner na tela inicial com os dias do teste.

## O que cada plano tem

| Recurso | Grátis | Pro (e teste de 7 dias) |
|---|---|---|
| Gravar jogos | ilimitado | ilimitado |
| Placar, tempo, marcações (Gol, Defesa…) | ✓ | ✓ |
| Live no YouTube / Instagram / RTMP | — | ✓ |
| Corte no Story do Instagram | — | ✓ |
| Gravar e live com o app em segundo plano | ✓ | ✓ |
| Tela "Já vamos começar" e intervalo | tela do Lance (texto editável) | **sua imagem e sua música** |
| Toque no CORTAR (30 s) | ✓ | ✓ |
| Segurar o CORTAR (60 s) | salva 30 s e avisa | ✓ |
| Cortes por jogo | **10** (o jogo segue gravando) | ilimitado |
| "Perdi o lance" | até **2 min** atrás | até 10 min |
| Comando de voz "Corta!" | — | ✓ |
| Botão de volume / controle Bluetooth | — | ✓ |
| Escudos dos times no placar | — | ✓ |
| Melhores momentos (juntar os cortes) | ✓ | ✓ |
| Jogo inteiro salvo na galeria | — (fica no app) | ✓ |
| Vender cortes (precisa do servidor) | — | ✓ |
| Achar jogador com IA (precisa do servidor) | — | ✓ |

Por quê: o Grátis resolve o básico (gravar, cortar, mandar no WhatsApp). O Pro
ganha em **conforto** (voz, controle, 60 s, sem limite) e **aparência** (escudos,
telas próprias, jogo inteiro). São coisas que quem testou por 7 dias sente falta.

## Contas de teste

Senha de todas: `lance123`. Aparecem na tela de login (toque para entrar).

| E-mail | Tipo | Estado |
|---|---|---|
| `visualizador@lance.app` | só assiste | tela de "colar o link" e lista de jogos seguidos |
| `gratis@lance.app` | grava | teste acabou há 23 dias → Grátis |
| `pro@lance.app` | grava | Pro pago por 1 ano |

Nas contas de teste, o Perfil tem "Testes do plano" para virar Pro, Grátis ou
voltar ao teste de 7 dias, e ver o app de cada jeito.

## Limitações de hoje (sem banco de dados)

- As contas ficam **neste celular** (`Documentos/contas.json`, senha com SHA-256 e sal).
  Trocar de celular = conta nova.
- A checagem de "um teste por CPF e e-mail" vale **só neste celular**. Para valer
  de verdade, ela precisa ir para o servidor (tabela `trial_claims` com CPF e
  e-mail únicos, guardando o CPF com hash). Sem isso, dá para burlar reinstalando.
- "Assinar" sem servidor ativa um **Pro de demonstração** (não cobra). O Pix
  de verdade já existe no backend (Mercado Pago) e entra quando o app usar o servidor.
- Os jogos e cortes ainda são do celular, não da conta: duas contas no mesmo
  celular veem os mesmos jogos.

## Link para a torcida

- Quem grava toca em **"Chamar a torcida"** (página do jogo) ou **"Link do meu
  Lance"** (Perfil). Com o servidor online, o link abre a página do jogo
  (`/j/:id`) ou do canal (`/c/:handle`): assistir ao vivo, ver o placar e baixar
  cada lance.
- Sem servidor ainda não existe página pública. Nesse caso o app explica isso e
  oferece mandar o vídeo dos melhores momentos direto.
- Quem só assiste cola o link na tela inicial. Os links ficam salvos na conta.

## Para decidir

1. 10 cortes por jogo no Grátis está bom? (era 5 na versão com servidor)
2. Marca d'água do Lance nos cortes do Grátis? Ajuda na divulgação, mas incomoda.
3. Preço: R$ 19,90/mês e R$ 179/ano (jogo avulso removido).

## Story do Instagram

O Instagram não deixa um app publicar sozinho no Story pelo celular: o Lance
abre o Instagram já com o corte no Story e a pessoa toca em "Seu story".
Publicar 100% sozinho exige a API oficial da Meta (conta profissional ligada a
uma Página, app aprovado pela Meta e o vídeo num endereço público, ou seja, o
servidor do Lance). Para o Instagram identificar o Lance, coloque o ID do app
do Facebook em `app.json` → `extra.facebookAppId`.
