# 11. Planos e pagamento por Pix

## O que está implementado

| | Grátis | Pro | Time | Jogo avulso |
|---|---|---|---|---|
| Preço | R$ 0 | R$ 19,90/mês (**1º mês R$ 9,90**) · R$ 179/ano | R$ 49,90/mês | R$ 4,90 |
| Jogos por mês | 2 | ilimitados | ilimitados | libera 1 jogo |
| Cortes por jogo | 5 | ilimitados | ilimitados | ilimitados no jogo |
| Duração do corte | 30 s | 15–60 s | 15–60 s | 15–60 s no jogo |
| Marca d'água | obrigatória | opcional | opcional | sem, no jogo |
| Cortes guardados | 7 dias | para sempre | para sempre | para sempre, no jogo |
| Jogo inteiro na galeria | não | sim | sim | sim, no jogo |

O plano Time hoje equivale ao Pro. Logo do time, logo de patrocinador e até 5 pessoas gravando ainda serão construídos (o app mostra "em breve").

**Onde cada limite é aplicado:** os limites valem no **servidor** (`backend/src/routes/api.ts`), que responde `402` com `code` (`LIMIT_GAMES`, `LIMIT_CLIPS`, `PLAN_WATERMARK`, `PLAN_DURATION`) e `offer`. O app abre a oferta: "Só este jogo (R$ 4,90)" ou "Ver planos". Os cortes vencidos do grátis são apagados de hora em hora pelo worker (`jobs/retention.ts`). O "jogo inteiro na galeria" é bloqueado no app.

**Pix não renova sozinho:** cada compra do Pro vale 30 ou 365 dias e soma ao tempo que ainda resta. A renovação automática (Pix Automático) fica para depois.

**Jogo avulso:** comprado de dentro de um jogo, libera aquele jogo. Comprado na tela de planos, vira crédito para o próximo jogo criado.

## Como o pagamento funciona

1. O app chama `POST /v1/payments` com o produto.
2. O servidor cria a cobrança no Mercado Pago e devolve o **QR Code** e o **Pix copia e cola** (válidos por 30 min).
3. O app consulta `GET /v1/payments/:id` a cada 3 s. O servidor pergunta ao Mercado Pago e, se aprovou, **entrega o benefício uma única vez**.
4. O webhook `POST /webhooks/mercadopago` acelera a confirmação. Ele nunca confia no conteúdo do aviso: sempre consulta o pagamento na API.

Sem `MP_ACCESS_TOKEN`, o servidor usa o **provedor de teste**: gera um Pix de mentira e a tela mostra **"Simular pagamento (teste)"**. Isso só funciona fora de produção (`DEV_PAYMENTS`).

## Ligar o Mercado Pago de verdade

1. Crie a conta em mercadopago.com.br (CPF ou CNPJ) e **cadastre uma chave Pix** na conta.
2. Em **Suas integrações** (developers), crie uma aplicação do tipo **Pagamentos online / Checkout API**.
3. Copie o **Access Token**: primeiro o de teste, depois o de produção.
4. Em **Webhooks**, cadastre a URL `https://SEU-SERVIDOR/webhooks/mercadopago`, marque o evento **Pagamentos** e copie a **assinatura secreta**.
5. No servidor, defina:
   ```
   MP_ACCESS_TOKEN=APP_USR-...      # token da aplicação
   MP_WEBHOOK_SECRET=...            # assinatura secreta do webhook
   PUBLIC_BASE_URL=https://SEU-SERVIDOR
   DEV_PAYMENTS=false
   ```
6. Faça uma compra de R$ 0,01 ou de R$ 4,90 com seu próprio banco e confira no app e no painel do Mercado Pago.

> Esta integração foi escrita sem acesso à documentação oficial no ambiente de desenvolvimento. Antes de abrir para o público, **confira na sandbox** os campos `point_of_interaction.transaction_data.qr_code` e `qr_code_base64` e o formato de `date_of_expiration`. A validação do `x-signature` também deve ser conferida. Os testes simulam o formato esperado (`backend/test/plans.test.ts`).

## Taxas

O Mercado Pago cobra uma taxa por Pix recebido. Confira o valor atual na sua conta antes de definir os preços finais.
