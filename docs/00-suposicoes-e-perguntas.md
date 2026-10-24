# 0. Suposições e perguntas críticas

## Suposições

1. **Nome do app: Lance** (nome do repositório; "lance" é o termo do futebol para jogada). Troca fácil: o texto aparece em `app.json`, na marca d'água e nas páginas web.
2. **O aparelho principal é Android intermediário** (Moto G, Galaxy A), filmando em 4G de quadra ou campo. iOS é suportado, mas a validação e os testes de calor e bateria começam pelo Android.
3. **Quem assiste não instala nada.** O link do WhatsApp abre uma página web leve (player HLS, placar, cortes e botão de baixar). O app é para quem grava; espectador com app vem na fase 2.
4. **O placar é desenhado no vídeo dentro do celular**, antes de codificar. Ele sai na live, na gravação local e em todos os cortes, sem nenhum processamento no servidor.
5. **O tempo de referência é o PDT do HLS** (`EXT-X-PROGRAM-DATE-TIME`), ou seja, o relógio do servidor de mídia. O app sincroniza o relógio com `GET /v1/time` e converte o toque para esse tempo. Assim o corte não depende do provedor de mídia.
6. **Servidor de mídia próprio (MediaMTX)** no MVP, por custo: recebe RTMP/SRT e gera HLS de 1 s. A interface fica isolada (webhooks e URL de HLS), então dá para trocar por AWS IVS, Cloudflare Stream ou Mux sem mexer na lógica de corte.
7. **O corte é gerado no servidor a partir dos segmentos da live**, que já estão lá. Isso cumpre a meta de menos de 10 s mesmo com internet fraca, porque o celular não precisa enviar 30 s de vídeo na hora. Sem live (sem internet ou só gravando), o corte sai do buffer do celular e é enviado depois por uma fila durável.
8. **Login sem senha**, por código via SMS, WhatsApp ou e-mail. O canal é criado junto com a conta (meta: primeiro corte em menos de 5 minutos).
9. **Retenção:** cortes por 12 meses no plano gratuito. A gravação completa fica no celular no MVP; o envio para a nuvem vem na fase 2.

## Perguntas críticas (até 5)

Se não houver resposta, sigo com a opção marcada como **padrão**, que é a mais simples.

| # | Pergunta | Padrão adotado |
|---|----------|----------------|
| 1 | Qual o nome definitivo do app e o domínio dos links? | **Lance**, domínio a definir (`PUBLIC_BASE_URL`) |
| 2 | Provedor de mídia: servidor próprio (mais barato, mais operação) ou gerenciado (IVS/Cloudflare/Mux, mais caro, menos operação)? | **MediaMTX próprio** atrás de CDN; abstração pronta para trocar |
| 3 | O MVP precisa sair nas duas lojas ao mesmo tempo, ou Android primeiro? | **Android primeiro**; iOS na sequência com o mesmo código JS |
| 4 | A marca d'água nos downloads vem ligada por padrão? | **Sim** (`LANCE • @canal`); o gravador pode desligar |
| 5 | Jogos de menores: o padrão do jogo novo deve ser "privado com PIN"? | **Público por padrão**, com aviso na tela de criação recomendando PIN para menores. Recomendo trocar para *privado* se o foco inicial for categorias de base |
