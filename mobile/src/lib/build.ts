/**
 * Diferenças entre o APK de teste e a versão da loja (Google Play).
 *
 * A versão da loja é gerada com LANCE_RELEASE=1 (ver app.config.js e
 * .github/workflows/android-release.yml): some com as contas de teste, o
 * "Pro de teste" sem pagar e o login por servidor de desenvolvimento.
 */
import Constants from 'expo-constants';

const extra = (Constants.expoConfig?.extra ?? {}) as {
  release?: boolean;
  supportEmail?: string;
  siteUrl?: string;
};

/** true na versão da loja. */
export const IS_RELEASE = extra.release === true;
/** Contas de teste, atalhos de plano e servidor de desenvolvimento. */
export const SHOW_TEST_TOOLS = !IS_RELEASE;
export const APP_VERSION = Constants.expoConfig?.version ?? '1.0.0';
/** E-mail de suporte e privacidade (app.json → extra.supportEmail). */
export const SUPPORT_EMAIL = extra.supportEmail?.trim() || null;
/** Site com a política e os termos (app.json → extra.siteUrl). Vazio = só dentro do app. */
export const SITE_URL = extra.siteUrl?.trim().replace(/\/+$/, '') || null;
