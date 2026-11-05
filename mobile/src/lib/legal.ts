/**
 * Política de privacidade e termos de uso (LGPD). O mesmo texto aparece no
 * app (tela /legal) e no site (site/*.html, gerado por scripts/legal-site.mjs).
 *
 * ANTES DE PUBLICAR: preencha o responsável e o e-mail em app.json →
 * extra.supportEmail (e CONTROLLER abaixo, se for empresa).
 */
export const LEGAL_UPDATED = '05/11/2026';
/** Quem responde pelos dados (pessoa física ou empresa, com CPF/CNPJ). */
export const CONTROLLER = 'o responsável pelo app Lance';

export interface LegalDoc {
  title: string;
  intro: string;
  sections: Array<{ h: string; p: string[] }>;
}

export const PRIVACY: LegalDoc = {
  title: 'Política de privacidade',
  intro: `Esta política explica quais dados o Lance usa, para quê e como você controla cada um. O Lance é mantido por ${CONTROLLER}, controlador dos dados conforme a Lei Geral de Proteção de Dados (Lei 13.709/2018).`,
  sections: [
    {
      h: '1. Dados que usamos',
      p: [
        'Conta: nome, e-mail, senha (guardada só como código embaralhado, nunca em texto) e, para quem grava, CPF.',
        'CPF: usado só para liberar o teste grátis do Pro uma única vez por pessoa. Guardamos uma versão embaralhada (hash) para essa checagem.',
        'Jogos e vídeos: nomes dos times, placar, cortes, o vídeo do jogo e as imagens e músicas que você escolher para as telas de abertura e intervalo. Ficam no seu celular.',
        'Chaves de transmissão (YouTube, Instagram, Facebook ou outro servidor): ficam só no seu celular, em área protegida, e são enviadas apenas para a plataforma da live que você escolheu.',
        'Câmera e microfone: usados só enquanto você grava ou faz live. O comando de voz "Corta!" é processado no próprio celular.',
        'Notificações: avisos de corte pronto, da gravação em andamento e do fim do teste grátis.',
      ],
    },
    {
      h: '2. Para que usamos',
      p: [
        'Criar e proteger sua conta, gravar, cortar e transmitir os jogos, liberar o plano certo (Grátis, teste ou Pro), evitar abuso do teste grátis e falar com você sobre a conta.',
        'Não vendemos seus dados. Não usamos seus vídeos para publicidade.',
      ],
    },
    {
      h: '3. Bases legais',
      p: ['Execução do contrato (fazer o app funcionar para você), legítimo interesse (prevenir fraude no teste grátis e manter a segurança) e consentimento (câmera, microfone e notificações, que você pode negar nas configurações do celular).'],
    },
    {
      h: '4. Com quem compartilhamos',
      p: [
        'Plataformas de live que você escolher (YouTube, Instagram, Facebook ou servidor próprio): recebem o vídeo e o som da transmissão.',
        'Instagram, WhatsApp e outros apps: só quando você toca em compartilhar ou postar no Story.',
        'Provedores de infraestrutura (servidores e armazenamento, como Supabase e Cloudflare) quando você usar recursos online, como o link do jogo para a torcida. Eles tratam os dados só para prestar o serviço.',
        'Pagamentos: feitos pelo Google Play (ou Pix pelo Mercado Pago, quando disponível). Não recebemos os dados do seu cartão.',
        'Autoridades, quando a lei exigir.',
      ],
    },
    {
      h: '5. Por quanto tempo',
      p: [
        'Enquanto a conta existir. Ao excluir a conta, apagamos nome, e-mail, senha e CPF. Fica só o hash do e-mail e do CPF, para o teste grátis não ser usado de novo.',
        'Vídeos no celular ficam até você apagar (no app ou ao excluir a conta com a opção de apagar os vídeos).',
      ],
    },
    {
      h: '6. Seus direitos',
      p: [
        'Você pode pedir acesso, correção, cópia, exclusão dos dados e informações sobre o uso deles, além de revogar consentimentos.',
        'Excluir a conta: no app, em Perfil → Excluir minha conta. Ou pelo e-mail de contato abaixo.',
      ],
    },
    {
      h: '7. Segurança',
      p: ['Senhas e CPF guardados com hash, chaves de transmissão em área protegida do celular e conexões com criptografia (HTTPS) nos recursos online.'],
    },
    {
      h: '8. Crianças e adolescentes',
      p: ['O Lance é para maiores de 18 anos ou para menores com autorização dos responsáveis. Ao gravar jogos de crianças, peça autorização dos responsáveis antes de transmitir ou publicar.'],
    },
    {
      h: '9. Contato e mudanças',
      p: ['Dúvidas ou pedidos: pelo e-mail de contato desta página. Avisaremos no app quando esta política mudar.'],
    },
  ],
};

export const TERMS: LegalDoc = {
  title: 'Termos de uso',
  intro: 'Ao criar a conta ou usar o Lance, você concorda com estes termos.',
  sections: [
    {
      h: '1. O que é o Lance',
      p: ['App para gravar jogos com placar, salvar os melhores lances com um toque e transmitir ao vivo nas suas próprias contas do YouTube, Instagram, Facebook ou outro servidor.'],
    },
    {
      h: '2. Sua conta',
      p: ['Use dados verdadeiros e guarde sua senha. Uma conta por pessoa. Você responde pelo que fizer com a sua conta.'],
    },
    {
      h: '3. Planos e teste grátis',
      p: [
        'O plano Grátis grava e corta jogos com os limites mostrados na tela de planos. O Pro libera todos os recursos.',
        'Quem grava ganha 7 dias de Pro grátis, uma vez por CPF e por e-mail, sem cobrança automática ao fim do teste.',
        'Assinaturas são cobradas pelo Google Play e se renovam até você cancelar na Play Store. Cancelar vale para o próximo período.',
      ],
    },
    {
      h: '4. O que você grava',
      p: [
        'Os vídeos são seus. Você é responsável pelo que grava, transmite e publica, e precisa ter o direito de fazer isso (autorização do local, dos atletas ou responsáveis e da organização do evento, quando for o caso).',
        'Não use o Lance para conteúdo ilegal, ofensivo, que exponha pessoas sem autorização ou que viole direitos de imagem e autorais.',
        'Músicas com direitos autorais nas telas de abertura e intervalo podem fazer as plataformas derrubarem a live. A escolha é sua.',
      ],
    },
    {
      h: '5. Lives em outras plataformas',
      p: ['A live acontece na sua conta de cada plataforma e segue as regras dela. O Lance não controla quedas, bloqueios ou remoções feitas por essas plataformas.'],
    },
    {
      h: '6. Limites do serviço',
      p: [
        'Fazemos o possível para o app funcionar bem, mas gravação e live dependem do celular, da bateria, do armazenamento e da internet. Faça cópia dos vídeos importantes.',
        'Podemos mudar recursos e limites dos planos, avisando no app. Mudanças de preço valem para o próximo período da assinatura.',
      ],
    },
    {
      h: '7. Encerramento',
      p: ['Você pode excluir a conta quando quiser (Perfil → Excluir minha conta). Podemos suspender contas que violem estes termos.'],
    },
    {
      h: '8. Lei e foro',
      p: ['Estes termos seguem as leis do Brasil, incluindo o Código de Defesa do Consumidor e a LGPD.'],
    },
  ],
};
