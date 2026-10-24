# 4. Mapa de telas

```mermaid
flowchart TD
  L[Entrar<br/>celular/e-mail + código] --> H[Início]
  H -- "● Gravar agora (1 toque)" --> R[Câmera / gravação]
  H -- Novo jogo com times --> N[Novo jogo<br/>esporte, times, privacidade/PIN] --> R
  H --> C[Meu canal]
  R -- corte pronto --> K[Corte<br/>assistir, baixar, compartilhar, editar, apagar]
  R -- Encerrar --> C
  C --> K

  subgraph Web sem login
    WJ[/j/:jogo<br/>live + placar + cortes/] --> WK[/k/:corte<br/>Baixar MP4 · WhatsApp/]
    WC[/c/:canal/] --> WK
  end
```

## App (gravador): fase 1

| Tela | Arquivo | Pontos principais |
|---|---|---|
| Entrar | `src/app/login.tsx` | nome + celular/e-mail → código de 6 dígitos (preenchido automaticamente por SMS) |
| Início | `src/app/index.tsx` | **"● Gravar agora"** cria o jogo "Casa x Visitante" e abre a câmera (caminho para o primeiro corte em menos de 5 min); lista de jogos |
| Novo jogo | `src/app/game/new.tsx` | esporte, times, privacidade (público, só com link, privado com PIN) e aviso sobre menores |
| Câmera | `src/app/game/[id]/record.tsx` | tela cheia na horizontal e tela sempre acesa. **Botão CORTAR de 168 pt** à direita, botões de marcação (gol, defesa, falta, jogada) que cortam já com a tag, placar com +/− grandes, cronômetro e troca de tempo, iniciar/parar live, selos de status (ao vivo, internet, buffer), avisos de calor, bateria, disco e rede com atalho para o modo economia, faixa de cortes recentes (salvando → enviando → ✓) |
| Meu canal | `src/app/channel.tsx` | grade de cortes, downloads, compartilhar canal |
| Corte | `src/app/clip/[id].tsx` | player, **Baixar e compartilhar** (folha do sistema: galeria, WhatsApp, Instagram, TikTok), enviar link, editar título, apagar |

### Layout da tela de câmera (horizontal)

```
┌───────────────────────────────────────────────────────────────┐
│ ● AO VIVO  Internet boa  Buffer 1240s              [Encerrar] │
│ ⚠ Celular esquentando: deixe na sombra…                       │
│                                                     ┌───────┐ │
│                  (preview da câmera)                │CORTAR │ │
│                                                     │últ.30s│ │
│ ┌─────────────────────────┐                         └───────┘ │
│ │ − Tigres        2   [+] │                  Gol Defesa Falta │
│ │ − Leões         1   [+] │                       Jogada      │
│ │ [▶ 12:05]   [2ºT ›]     │  ✓ Gol • Tigres 2x1…  [Parar live]│
│ └─────────────────────────┘                                   │
└───────────────────────────────────────────────────────────────┘
```

Acessibilidade: alvos de toque de pelo menos 56 pt (o botão de corte tem 168), fundo escuro com texto claro (alto contraste no sol), rótulos de acessibilidade nos botões e uso com uma mão (polegar direito no botão de corte).

## Fases seguintes

| Tela | Fase |
|---|---|
| Checklist pré-jogo completo (teste de live de 30 s, permissões, espaço em disco) | 1.1 |
| Mesário: placar controlado de outro celular por link | 2 |
| Espectador no app: live com DVR, botão de corte, biblioteca, chat, reações, enquete | 2 |
| Replay instantâneo em câmera lenta na live | 2 |
| Destinos de multistream e agendamento | 2 |
| Ângulos (vários celulares), troca de câmera ao vivo | 3 |
| Liga: tabela, artilharia, calendário, patrocinadores, Pix | 3 |
| Painel do gravador: visualizações, downloads, tempo assistido | 2–3 |
