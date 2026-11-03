/**
 * Passo a passo para configurar a live em cada plataforma, com links diretos
 * para as páginas de configuração. Os links podem mudar: confira de tempos em tempos.
 */
import type { LivePlatform } from './liveTargets';

export interface GuideLink {
  label: string;
  url: string;
}

export interface GuideStep {
  title: string;
  text: string;
  link?: GuideLink;
}

export interface LiveGuide {
  platform: LivePlatform;
  intro: string;
  /** O que precisa estar pronto antes (conta, verificação…). */
  needs: string[];
  steps: GuideStep[];
  tips: string[];
}

export const LIVE_GUIDES: Record<LivePlatform, LiveGuide> = {
  youtube: {
    platform: 'youtube',
    intro: 'Configura uma vez e usa em todos os jogos: a chave do YouTube não muda.',
    needs: ['Conta Google com canal no YouTube', 'Telefone para verificar o canal'],
    steps: [
      {
        title: 'Verifique o canal',
        text: 'Confirme seu número de telefone. Sem isso o YouTube não libera a live.',
        link: { label: 'Abrir verificação', url: 'https://www.youtube.com/verify' },
      },
      {
        title: 'Ative a transmissão ao vivo',
        text: 'Abra a Sala de controle ao vivo e aceite ativar a live. Na primeira vez o YouTube pode levar até 24 horas para liberar, então faça isso antes do dia do jogo.',
        link: { label: 'Abrir sala de controle', url: 'https://studio.youtube.com/channel/UC/livestreaming' },
      },
      {
        title: 'Copie a chave de transmissão',
        text: 'Na sala de controle, aba "Transmissão", em "Configurações da transmissão": toque em COPIAR ao lado de "Chave de transmissão". Escolha a chave padrão (fixa) para não precisar trocar.',
        link: { label: 'Abrir aba Transmissão', url: 'https://studio.youtube.com/channel/UC/livestreaming/stream' },
      },
      {
        title: 'Cole no Lance',
        text: 'Novo jogo → Gravar e transmitir → YouTube → cole a chave. O endereço do servidor já vem preenchido. A chave fica salva só neste celular.',
      },
      {
        title: 'Entre ao vivo',
        text: 'Na câmera, toque em INICIAR LIVE. Em alguns segundos o vídeo aparece na sala de controle e a live começa sozinha (deixe "Início automático" ligado).',
      },
    ],
    tips: [
      'Se a sala de controle abrir no app do YouTube Studio, use o menu do navegador → "Site para computador".',
      'Para ver a live: youtube.com/@seucanal/live.',
      'Nunca mostre a chave em print: quem tem a chave transmite no seu canal.',
    ],
  },
  instagram: {
    platform: 'instagram',
    intro: 'A chave do Instagram muda a cada live: você cola na hora de começar.',
    needs: ['Conta profissional (Criador ou Empresa)', 'Um computador (ou navegador em "site para computador") para gerar a chave'],
    steps: [
      {
        title: 'Mude para conta profissional',
        text: 'No app do Instagram: Perfil → ☰ → Tipo de conta e ferramentas → Mudar para conta profissional. Leva 1 minuto e é grátis.',
      },
      {
        title: 'Gere a chave no computador',
        text: 'Abra o instagram.com no computador, clique em "+ Criar" → "Ao vivo". Dê um título, escolha o público e avance até aparecer "URL da transmissão" e "Chave de transmissão". Deixe essa página aberta.',
        link: { label: 'Abrir instagram.com', url: 'https://www.instagram.com/' },
      },
      {
        title: 'No Lance, inicie a câmera em pé',
        text: 'Novo jogo → Gravar e transmitir → Instagram (o formato muda para em pé). Vá para a câmera e toque em INICIAR LIVE.',
      },
      {
        title: 'Cole a URL e a chave',
        text: 'Copie a URL e a chave do computador e cole no Lance (dá para mandar para você mesmo no WhatsApp). Toque em INICIAR LIVE.',
      },
      {
        title: 'Clique em "Ir ao vivo" no computador',
        text: 'Quando a imagem do Lance aparecer na prévia do Instagram, clique em "Ir ao vivo". Só aí os seguidores veem.',
      },
    ],
    tips: [
      'Não feche a página do Instagram no computador: a chave deixa de valer.',
      'As lives por chave duram cerca de 1 hora. Para jogos longos, prefira o YouTube.',
      'Sem computador: no Chrome do celular, abra instagram.com e ative "Site para computador" no menu.',
    ],
  },
  facebook: {
    platform: 'facebook',
    intro: 'Com a chave persistente, configura uma vez e usa sempre.',
    needs: ['Perfil ou Página no Facebook'],
    steps: [
      {
        title: 'Abra o Live Producer',
        text: 'Escolha onde publicar (seu perfil ou a Página do time) e selecione "Software de transmissão".',
        link: { label: 'Abrir Live Producer', url: 'https://www.facebook.com/live/producer' },
      },
      {
        title: 'Ative a chave persistente',
        text: 'Em "Configuração da transmissão", ligue "Usar chave de transmissão persistente" e copie a chave.',
      },
      {
        title: 'Cole no Lance e entre ao vivo',
        text: 'Novo jogo → Gravar e transmitir → Facebook → cole a chave. Na câmera, INICIAR LIVE. Se o Facebook pedir, clique em "Transmitir ao vivo" no Live Producer.',
      },
    ],
    tips: ['A chave de uma Página não funciona em outra.'],
  },
  custom: {
    platform: 'custom',
    intro: 'Qualquer serviço que aceite RTMP ou RTMPS (Twitch, Kick, Restream…).',
    needs: ['Endereço do servidor (rtmp:// ou rtmps://) e chave do serviço'],
    steps: [
      { title: 'Pegue o endereço e a chave', text: 'No painel do serviço, procure "RTMP", "servidor de ingestão" ou "chave de transmissão".' },
      { title: 'Cole no Lance', text: 'Novo jogo → Gravar e transmitir → Outro (RTMP) → cole o endereço e a chave.' },
    ],
    tips: ['Com o Restream dá para mandar a mesma live para YouTube e Instagram ao mesmo tempo.'],
  },
};
