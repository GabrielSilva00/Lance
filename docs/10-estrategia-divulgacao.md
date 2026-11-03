# 10. Estratégia de divulgação orgânica e monetização

Objetivo: fazer as **pessoas certas** usarem o Lance sem gastar com anúncio, e chegar às **primeiras receitas** em 90 dias.

A ideia central: **cada corte compartilhado é uma propaganda.** Um gol de 30 s no grupo de WhatsApp da família, com "LANCE • @canal" no canto e o link, chega a dezenas de pessoas que jogam, têm filho que joga ou organizam jogo. O crescimento vem de fazer **poucos gravadores certos** gerarem **muitos cortes compartilhados**.

> Os números deste documento (preços, metas, taxas) são **hipóteses para testar**, não dados de mercado. Ajuste com o que os primeiros usuários mostrarem.

---

## 1. Para quem é (e para quem não é, por enquanto)

Quem **grava** é quem decide usar e quem paga. Quem **assiste** é o canal de divulgação.

| Público | Dor que o Lance resolve | Quem decide | Paga? | Prioridade |
|---|---|---|---|---|
| **Pais e mães de atletas de base** (futsal, society, campo, vôlei) | Filmam o jogo inteiro e perdem o gol, ou ficam horas procurando o lance no vídeo | O próprio pai/mãe | Pouco, mas compartilham muito | ⭐⭐⭐ Porta de entrada |
| **Escolinhas e categorias de base** | Precisam de conteúdo para o Instagram, para reter alunos e mostrar evolução aos pais | Dono ou coordenador | Sim (mensal) | ⭐⭐⭐ Primeiro cliente pagante |
| **Organizadores de liga e campeonato amador** (várzea, society, empresas, igrejas) | Querem divulgar o campeonato, valorizar patrocinadores, ter "melhores momentos" da rodada | Organizador | Sim (por campeonato ou mensal), e cobra do patrocinador | ⭐⭐⭐ Maior ticket |
| **Arenas de society, quadras e beach tennis** | Querem diferencial para lotar horários e fidelizar turmas | Dono da arena | Sim (mensal), pode revender ao jogador | ⭐⭐ Depois de validar com os anteriores |
| **Times amadores ("peladas" fixas, times de várzea)** | Querem os lances para zoar e postar | Capitão / "o cara do celular" | Pouco | ⭐⭐ Espalha rápido |
| Clubes profissionais e emissoras | Já têm equipe e equipamento | — | — | ❌ Fora do foco agora |

**Perfil do primeiro gravador ideal:** pai, treinador ou organizador que **já filma jogos com o celular** e **já posta** em grupo de WhatsApp ou Instagram. Essa pessoa não precisa ser convencida a filmar, só a filmar com o Lance.

---

## 2. Antes de divulgar: o que precisa estar pronto

Divulgar um produto que falha no primeiro jogo queima o boca a boca. Ordem:

1. **App Android funcionando em aparelho real** (tarefa 1 do `docs/09`): câmera, CORTAR, corte no canal e vídeo na galeria.
2. **Servidor estável na internet** (não no PC): Fly.io/Render + Postgres + R2 (`docs/06`, opção B).
3. **5 a 10 gravadores-piloto** usando em jogos reais por 2 a 3 semanas, com você por perto (no WhatsApp) para corrigir rápido.
4. Só então abrir para mais gente.

Enquanto o app não está pronto, a **demo na Vercel** (`/demo` e `/demo/gravar`) já serve para mostrar a ideia em conversas.

---

## 3. A mensagem certa para cada público

**Frase geral:** *"Filme o jogo. Toque em CORTAR. O gol fica pronto para mandar no grupo em segundos."*

| Público | Mensagem | Prova que convence |
|---|---|---|
| Pais | "Nunca mais perca o gol do seu filho procurando no vídeo de 1 hora." | Um corte do próprio filho, pronto na hora |
| Escolinha | "Conteúdo pronto para o Instagram da escolinha toda semana, sem editor." | Um Reels com os 5 melhores lances da rodada |
| Liga | "Melhores momentos da rodada no mesmo dia, com o nome do patrocinador." | Página da liga com cortes e placar |
| Arena | "Seus clientes saem do jogo com o gol no celular, e marcam de novo." | Turma da arena compartilhando cortes no grupo |

Evite termos técnicos (HLS, buffer, RTMP). Fale de **gol, lance, grupo da família, Instagram da escolinha**.

---

## 4. Canais orgânicos (do mais forte para o mais fraco)

### 4.1 O próprio produto (crescimento embutido)
Já existe no app; é só cuidar:
- **Marca d'água** "LANCE • @canal" em todo corte baixado (no plano grátis).
- **Link na mensagem do WhatsApp** de cada corte (`/k/...`) → página com botão **"Grave os jogos do seu time com o Lance"**. *(Adicionar esse botão.)*
- **Página do jogo** (`/j/...`) mostra os melhores momentos e convida quem assiste a gravar o próximo jogo.
- Meta: **cada corte compartilhado deve trazer pelo menos 1 visita nova**. Medir com o parâmetro `?ref=` no link.

### 4.2 WhatsApp (o canal número 1 no Brasil)
- Os grupos de pais, de times e de ligas são onde os cortes circulam. **Não faça spam em grupos**: entre pelos gravadores-piloto, que postam os próprios cortes.
- Crie uma **comunidade "Lance – Gravadores"** para suporte, dicas e novidades. Ela vira o laboratório de feedback.

### 4.3 Instagram e TikTok (vídeo curto)
- Perfil **@lance** (ou o nome escolhido) postando **os melhores cortes da semana**, sempre com autorização de quem gravou e, se houver menores, dos responsáveis.
- Formatos que funcionam:
  - "Golaço da semana" (corte em pé, 15 a 30 s, com legenda do time e da cidade);
  - "Antes e depois": pai procurando o gol no vídeo de 1 h × toque no CORTAR;
  - bastidores de liga de várzea e escolinha.
- **Marque** o time, a escolinha e a liga. Eles repostam, e é aí que você alcança o público certo.
- Ritmo mínimo: **3 Reels por semana + stories diários** com cortes de usuários.

### 4.4 Parcerias locais (onde estão os pagantes)
- **Ligas e campeonatos da sua cidade/região:** ofereça o Lance **de graça para o campeonato inteiro** em troca de: anúncio no grupo da liga, logo do Lance na página da liga e um depoimento do organizador.
- **Escolinhas:** 1 mês grátis com você ajudando a configurar no primeiro jogo.
- **Arenas de society e beach tennis:** cartaz com QR Code na quadra ("Grave seu jogo e corte os lances – grátis") e oferta para o dono.

### 4.5 Embaixadores
- Escolha **10 gravadores ativos** (pais e treinadores que mais cortam) e dê o **plano pago grátis** em troca de indicar o app.
- Programa **"Indique e ganhe"**: cada novo gravador que fizer o primeiro corte dá **1 mês de plano pago** para quem indicou. *(Precisa ser construído.)*

### 4.6 Busca e páginas públicas (médio prazo)
- Páginas de **liga/time/cidade** (`/c/...` e futuras páginas de liga) com títulos como "Melhores momentos – Copa X de Futsal – Campinas". Elas aparecem no Google quando alguém busca o campeonato.

---

## 5. Como cobrar (modelo freemium)

Grátis para criar o hábito; pago para quem usa toda semana ou usa como negócio.

| Plano | Para quem | Preço (hipótese) | O que tem |
|---|---|---|---|
| **Grátis** | Pais e times | R$ 0 | Gravar, cortar, canal, download **com marca d'água**, cortes guardados por 3 meses |
| **Gravador Pro** | Pai/mãe engajado, "o cara do celular" | **R$ 14,90/mês** ou R$ 119/ano | Sem marca d'água, cortes guardados para sempre, vídeo vertical para Reels, compilado automático do jogo |
| **Escolinha / Time** | Escolinhas, times de base | **R$ 79 a R$ 149/mês** | Vários gravadores no mesmo canal, logo da escolinha no vídeo, página do time, relatório de visualizações |
| **Liga** | Organizadores | **R$ 199 a R$ 499 por campeonato** (ou mensal) | Página da liga com tabela e artilheiros, vários jogos ao mesmo tempo, **banner de patrocinador** no vídeo e nos cortes, relatório de exibições para mostrar ao patrocinador |
| **Arena** | Donos de quadra | **R$ 199 a R$ 399/mês** | Câmera fixa da arena, cortes para os clientes com a marca da arena, página da arena |

Outras receitas: **Pix por jogo** (ex.: R$ 4,90 para tirar a marca d'água de um jogo), **doação ao gravador** e **patrocínio** dentro da liga.

**Por que o organizador paga:** ele **revende o espaço do patrocinador** no vídeo e nos cortes. O Lance vira uma fonte de dinheiro para ele, não um custo.

### O que precisa ser construído para cobrar
1. Planos e limites no backend (marca d'água, retenção, número de gravadores).
2. Pagamento: **Pix + cartão** com assinatura recorrente (ex.: Mercado Pago, Asaas ou Pagar.me).
3. Banner de patrocinador no vídeo (o placar desenhado no vídeo já é a base técnica).
4. Página da liga (tabela, artilheiros, jogos).
5. Indique e ganhe.

---

## 6. Plano de 90 dias

### Semanas 1–4: validar com poucos (meta: 10 gravadores ativos)
- [ ] App Android estável e servidor na internet.
- [ ] Lista de 30 contatos: pais de atletas, 5 escolinhas, 3 ligas, 3 arenas da sua cidade.
- [ ] Mensagem individual (modelos na seção 7) e acompanhar o **primeiro jogo** de cada um.
- [ ] Comunidade de WhatsApp "Lance – Gravadores".
- [ ] Coletar: tempo até o primeiro corte, cortes por jogo, o que travou e depoimentos.

### Semanas 5–8: primeira liga + conteúdo (meta: 1 liga, 3 escolinhas, 50 gravadores)
- [ ] Fechar **1 campeonato** com o Lance de graça (troca por divulgação).
- [ ] Perfil no Instagram/TikTok com 3 Reels por semana de cortes reais (com autorização).
- [ ] Botão "Grave os jogos do seu time" nas páginas de corte e de jogo, com rastreio `?ref=`.
- [ ] Construir planos e pagamento (Pix).

### Semanas 9–12: começar a cobrar (meta: primeiros 10 pagantes)
- [ ] Ligar o **Gravador Pro** para quem mais usa (oferta de lançamento: 50% no primeiro ano).
- [ ] Propor o **plano Escolinha** às escolinhas do piloto, com o relatório de visualizações como argumento.
- [ ] Propor o **plano Liga** para o próximo campeonato, já com patrocinador.
- [ ] Indique e ganhe no ar.

---

## 7. Mensagens prontas

**Para pai/mãe (WhatsApp):**
> Oi, [nome]! Vi que você filma os jogos do [filho] 👏 Estou lançando um app que resolve o "perdi o gol": você filma normal e, quando sai o lance, toca em CORTAR. Os últimos 30 segundos ficam prontos para mandar no grupo na hora. Posso te mostrar no próximo jogo? É grátis.

**Para escolinha (Instagram DM ou WhatsApp):**
> Olá! Sou o [nome], criador do Lance, um app para gravar os jogos da base e gerar os melhores lances na hora, prontos para o Instagram da escolinha. Quero oferecer 1 mês grátis e configurar com vocês no primeiro jogo. Podemos conversar 10 minutos?

**Para organizador de liga:**
> Olá, [nome]! Organizo/desenvolvo o Lance: os jogos do campeonato filmados pelo celular, com os melhores momentos no mesmo dia e a marca dos patrocinadores no vídeo. Quero oferecer de graça para a [Copa X] em troca de divulgação. Assim vocês ainda têm um espaço a mais para vender aos patrocinadores. Topa testar numa rodada?

**Para dono de arena:**
> Oi, [nome]! Tenho um app que deixa os clientes da arena saírem do jogo com os gols no celular, prontos para o grupo, com a marca da arena. Quero instalar de graça por 30 dias numa quadra e medir quantos cortes as turmas compartilham. Posso passar aí?

---

## 8. Métricas (o que acompanhar toda semana)

| Etapa | Métrica | Meta inicial (hipótese) |
|---|---|---|
| Ativação | Instalou → fez o 1º corte em menos de 5 min | 60% |
| Uso | Cortes por jogo gravado | ≥ 3 |
| Viralidade | Visitas às páginas de corte por corte criado | ≥ 5 |
| Aquisição | Novos gravadores vindos de links de corte (`?ref=`) | 30% dos novos |
| Retenção | Gravadores que voltam a gravar na semana seguinte | 40% |
| Receita | Gravadores ativos que viram pagantes | 5% a 10% |
| Liga | Patrocinador vendido pelo organizador usando o Lance | 1 no primeiro campeonato |

O backend já registra cortes, downloads e o tempo toque→corte. Faltam visitas e origem (`?ref=`).

---

## 9. Cuidados

- **Menores de idade:** só publique cortes de crianças **com autorização dos responsáveis**. Prefira jogos privados (PIN) para a base, e não use rostos de crianças em anúncio sem termo assinado (LGPD/ECA).
- **Direitos de transmissão:** não incentive gravar eventos com direitos exclusivos (campeonatos oficiais, federações).
- **Música:** cortes com música ambiente protegida podem ser derrubados no Instagram/TikTok. Oriente postar com o áudio do jogo.
- **Promessas:** não divulgue a live no YouTube/Instagram até ela funcionar (`docs/08`).

---

## 10. Próximos passos no produto que ajudam a vender

1. Botão **"Grave os jogos do seu time"** + rastreio `?ref=` nas páginas públicas.
2. **Planos e pagamento** (Pix e cartão).
3. **Banner de patrocinador** no vídeo e nos cortes.
4. **Página da liga** (tabela, artilheiros, rodadas).
5. **Compilado automático** do jogo (melhores momentos em 1 min, vertical para Reels).
6. **Indique e ganhe.**
