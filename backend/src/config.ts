import os from 'node:os';

export interface Config {
  port: number;
  host: string;
  /** URL pública da API/páginas web (links de compartilhamento, QR code). */
  publicBaseUrl: string;
  databaseUrl: string | null;
  authSecret: string;
  /** Em dev o código OTP volta na resposta em vez de ir por SMS/e-mail. */
  devOtp: boolean;
  storage:
    | { kind: 'local'; dir: string }
    | { kind: 's3'; bucket: string; region: string; endpoint?: string; publicEndpoint?: string; forcePathStyle: boolean };
  media: {
    /** Onde o worker lê o HLS (rede interna ou diretório local). */
    hlsInternalBaseUrl: string;
    /** Onde o espectador lê o HLS (CDN). */
    hlsPublicBaseUrl: string;
    rtmpBaseUrl: string;
    srtBaseUrl: string;
    ingestDelayMs: number;
    postRollMs: number;
    /** Tempo máximo esperando o fim da janela ser publicado. */
    waitForSegmentsMs: number;
    /** Segredo que o MediaMTX envia nos webhooks. */
    hookSecret: string;
  };
  ffmpegPath: string;
  ffprobePath: string;
  watermarkFont: string | null;
  workerConcurrency: number;
  /** Live de teste + botão CORTAR em /demo (sem banco nem servidor de mídia). */
  demo: { enabled: boolean; assetsDir: string };
  payments: {
    /** Mercado Pago quando há token; senão o provedor de teste. */
    mpAccessToken: string | null;
    /** Segredo do webhook do Mercado Pago (valida x-signature). */
    mpWebhookSecret: string | null;
    /** Permite "simular pagamento" com o provedor de teste (nunca em produção). */
    devPayments: boolean;
  };
  /** IA que acha os lances de um jogador pela foto (Claude). Sem chave, desligada. */
  ai: { anthropicApiKey: string | null; model: string };
}

/** Primeiro IPv4 da rede local (para o celular alcançar o PC no Wi-Fi). */
export function lanAddress(): string | null {
  for (const list of Object.values(os.networkInterfaces())) {
    for (const a of list ?? []) {
      if (a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254.')) return a.address;
    }
  }
  return null;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const port = Number(env.PORT ?? 8080);
  // Sem PUBLIC_BASE_URL, usa o IP do PC na rede: os links de upload e
  // download precisam ser alcançáveis pelo celular, não "localhost".
  const publicBaseUrl = env.PUBLIC_BASE_URL ?? `http://${lanAddress() ?? 'localhost'}:${port}`;
  const s3Bucket = env.S3_BUCKET;
  return {
    port,
    host: env.HOST ?? '0.0.0.0',
    publicBaseUrl,
    databaseUrl: env.DATABASE_URL ?? null,
    authSecret: env.AUTH_SECRET ?? 'dev-secret-troque-em-producao',
    devOtp: (env.DEV_OTP ?? (env.NODE_ENV === 'production' ? 'false' : 'true')) === 'true',
    storage: s3Bucket
      ? {
          kind: 's3',
          bucket: s3Bucket,
          region: env.S3_REGION ?? 'auto',
          endpoint: env.S3_ENDPOINT,
          publicEndpoint: env.S3_PUBLIC_ENDPOINT,
          forcePathStyle: env.S3_FORCE_PATH_STYLE === 'true',
        }
      : { kind: 'local', dir: env.LOCAL_STORAGE_DIR ?? '.data/storage' },
    media: {
      hlsInternalBaseUrl: env.HLS_INTERNAL_BASE_URL ?? 'http://localhost:8888',
      hlsPublicBaseUrl: env.HLS_PUBLIC_BASE_URL ?? 'http://localhost:8888',
      rtmpBaseUrl: env.RTMP_BASE_URL ?? 'rtmp://localhost:1935',
      srtBaseUrl: env.SRT_BASE_URL ?? 'srt://localhost:8890',
      ingestDelayMs: Number(env.INGEST_DELAY_MS ?? 1000),
      postRollMs: Number(env.POST_ROLL_MS ?? 1000),
      waitForSegmentsMs: Number(env.WAIT_FOR_SEGMENTS_MS ?? 15000),
      hookSecret: env.MEDIA_HOOK_SECRET ?? 'dev-hook-secret',
    },
    ffmpegPath: env.FFMPEG_PATH ?? 'ffmpeg',
    ffprobePath: env.FFPROBE_PATH ?? 'ffprobe',
    watermarkFont: env.WATERMARK_FONT ?? null,
    workerConcurrency: Number(env.WORKER_CONCURRENCY ?? 2),
    demo: { enabled: env.DEMO_MODE === 'true', assetsDir: env.DEMO_ASSETS_DIR ?? 'demo-assets' },
    payments: {
      mpAccessToken: env.MP_ACCESS_TOKEN || null,
      mpWebhookSecret: env.MP_WEBHOOK_SECRET || null,
      devPayments: (env.DEV_PAYMENTS ?? (env.NODE_ENV === 'production' ? 'false' : 'true')) === 'true',
    },
    ai: { anthropicApiKey: env.ANTHROPIC_API_KEY || null, model: env.AI_MODEL || 'claude-opus-5-5' },
  };
}
