/**
 * Passo a passo de cada funcionalidade. Usado nas boas-vindas (primeiro
 * acesso) e na página "Como usar", onde dá para rever um passo sozinho.
 * Passos com `toggle` deixam a pessoa ligar ou não aquele botão na gravação.
 */
import type { RecorderPrefs } from '../state/prefs';

export type TutorialToggle = keyof Pick<RecorderPrefs, 'showTags' | 'showMissed' | 'voiceCut' | 'volumeCut'>;

export type TutorialVisual = 'cut' | 'hold' | 'score' | 'tags' | 'missed' | 'voice' | 'volume' | 'pause' | 'live' | 'summary' | 'logos' | 'sell' | 'ai' | 'done';

export interface TutorialStep {
  id: string;
  /** Nome curto (lista do "Como usar"). */
  name: string;
  title: string;
  text: string;
  tips?: string[];
  visual: TutorialVisual;
  /** Botão opcional da tela de gravação que este passo liga/desliga. */
  toggle?: TutorialToggle;
  toggleLabel?: string;
  /** Essencial: sempre na tela de gravação. */
  essential?: boolean;
  /** Recurso do plano Pro. */
  pro?: boolean;
}

export const TUTORIAL: TutorialStep[] = [
  {
    id: 'cortar',
    name: 'CORTAR',
    title: 'Aconteceu? Toque em CORTAR.',
    text: 'O Lance grava o jogo todo no celular. Quando sair o lance, toque no botão vermelho: ele salva os 30 segundos que acabaram de acontecer. Não precisa ser rápido, o lance já passou e está guardado.',
    tips: ['O corte fica pronto em segundos, em "Cortes".', 'Funciona sem internet.'],
    visual: 'cut',
    essential: true,
  },
  {
    id: 'segurar',
    name: 'Segurar o CORTAR',
    title: 'Segure para um lance longo.',
    text: 'Jogada que começou lá atrás, gol com comemoração, confusão? Segure o CORTAR até vibrar: salva 60 segundos em vez de 30.',
    visual: 'hold',
    essential: true,
    pro: true,
  },
  {
    id: 'placar',
    name: 'Placar e tempo',
    title: 'Placar no vídeo, com um toque.',
    text: 'Toque no número do time para marcar gol. Segure para tirar um (se marcou errado). Toque no relógio para iniciar ou pausar e no "1ºT" para o próximo tempo.',
    tips: ['Placar e tempo aparecem no vídeo e em todos os cortes.', 'Dá para desligar os dois em Ajustes: o vídeo sai limpo.'],
    visual: 'score',
    essential: true,
  },
  {
    id: 'escudos',
    name: 'Escudos dos times',
    title: 'Coloque o escudo do time.',
    text: 'Em Ajustes → Escudo, escolha uma imagem da galeria. Ela aparece no placar da tela e do vídeo. O Lance lembra o escudo pelo nome do time, então no próximo jogo ele já vem.',
    visual: 'logos',
    pro: true,
  },
  {
    id: 'marcacoes',
    name: 'Marcações',
    title: 'Gol, Defesa, Falta, Jogada.',
    text: 'Em vez do CORTAR, toque no tipo do lance: o corte já sai com o nome certo ("Gol aos 12 min do 1º tempo") e fica fácil de achar depois.',
    visual: 'tags',
    toggle: 'showTags',
    toggleLabel: 'Mostrar as marcações na gravação',
  },
  {
    id: 'perdi',
    name: 'Perdi o lance',
    title: 'Esqueceu de apertar? Volte no tempo.',
    text: 'Toque em ⏪ e diga há quanto tempo foi: 1, 2, 3, 5 ou 10 minutos. O Lance corta aquele momento da gravação que já está no celular.',
    visual: 'missed',
    toggle: 'showMissed',
    toggleLabel: 'Mostrar o botão ⏪ na gravação',
  },
  {
    id: 'voz',
    name: 'Comando de voz',
    title: 'Fale "Corta!".',
    text: 'Com as mãos ocupadas ou o celular no tripé, é só falar "Corta!" (ou "corta aí"). O Lance ouve pelo mesmo microfone da gravação e salva o lance.',
    tips: ['Precisa de Android 13 ou mais novo.', 'Em lugar muito barulhento, fale perto do celular.', 'Um microfone amarelo aparece no topo quando está ouvindo.'],
    visual: 'voice',
    pro: true,
    toggle: 'voiceCut',
    toggleLabel: 'Ligar o comando de voz',
  },
  {
    id: 'controle',
    name: 'Botão de volume e controle',
    title: 'Corte de longe.',
    text: 'Os botões de volume do celular viram CORTAR. Melhor ainda: um controle Bluetooth de selfie (uns R$ 15) no bolso de quem está no banco. Celular no tripé, controle na mão.',
    tips: ['Na gravação o volume não muda: o Lance devolve o volume de antes.'],
    visual: 'volume',
    pro: true,
    toggle: 'volumeCut',
    toggleLabel: 'Botão de volume e controle cortam',
  },
  {
    id: 'abertura',
    name: 'Já vamos começar',
    title: 'Abra a câmera sem pressa.',
    text: 'Ao abrir a câmera, quem assiste a live vê a tela "Já vamos começar" (sua imagem e música). Nesse tempo você arruma o celular, escolhe os botões, a tela de pausa e os escudos. Quando estiver pronto, toque em COMEÇAR O JOGO.',
    tips: ['Antes do jogo começar.', 'Dá para preparar tudo antes em Ajustes da gravação.'],
    visual: 'pause',
    essential: true,
  },
  {
    id: 'pausa',
    name: 'Pausar',
    title: 'Intervalo? Pause.',
    text: 'Toque em ⏸ no topo. Quem assiste a live vê uma tela de intervalo (sua imagem ou a do Lance, com o placar) e ouve a música que você escolher, o microfone (para narrar) ou silêncio. O intervalo também fica no vídeo do jogo, com a sua narração. Toque em CONTINUAR para voltar.',
    tips: ['A imagem, o texto e a música ficam salvos para os próximos jogos.', 'Música com direitos autorais pode derrubar a live: prefira músicas livres.'],
    visual: 'pause',
    essential: true,
  },
  {
    id: 'live',
    name: 'Live no YouTube e Instagram',
    title: 'Transmita ao vivo.',
    text: 'Em Novo jogo, escolha "Ao vivo". Na câmera, toque em INICIAR LIVE. Se a internet cair, a live volta sozinha e a gravação e os cortes continuam.',
    tips: ['Pode sair do app: a live e a gravação continuam. A notificação tem o botão CORTAR.'],
    visual: 'live',
    pro: true,
  },
  {
    id: 'replay',
    name: 'Replay do lance',
    title: 'Viu o lance depois? Ainda dá.',
    text: 'Toque em REPLAY: o app pega os últimos 10 s a 5 min (escolha em Ajustes), sem áudio e sem parar a gravação. Na prévia dá para ver em câmera lenta, pausar, ir quadro a quadro e somar 5 s antes ou depois. Depois: salvar, descartar ou pôr NO AR para quem assiste.',
    tips: ['Falando "Replay", ele salva e já põe no ar, sem tocar na tela.', 'Na página do jogo, a linha do tempo leva direto a cada lance.'],
    visual: 'live',
    pro: true,
  },
  {
    id: 'resumo',
    name: 'Resumo do jogo',
    title: 'Todos os lances num vídeo só.',
    text: 'Abra um corte e toque em "Resumo do jogo": o Lance junta todos os lances daquele jogo num vídeo, pronto para o WhatsApp.',
    visual: 'summary',
  },
  {
    id: 'vender',
    name: 'Vender cortes',
    title: 'Ganhe com os seus cortes.',
    text: 'No Pro, ligue "Vender cortes" no seu canal e defina o preço. Quem abre o link vê uma prévia com marca d\'água e borrada; para baixar o vídeo limpo, paga no Pix.',
    visual: 'sell',
    pro: true,
  },
];

export const tutorialStep = (id: string) => TUTORIAL.find((t) => t.id === id) ?? null;
