/**
 * Assina o build "release" com a chave de envio do Google Play quando as
 * variáveis existem (no GitHub elas vêm dos secrets, nunca do repositório):
 *   LANCE_UPLOAD_STORE_FILE, LANCE_UPLOAD_STORE_PASSWORD,
 *   LANCE_UPLOAD_KEY_ALIAS, LANCE_UPLOAD_KEY_PASSWORD
 * Sem elas, continua com a chave de debug (APK de teste).
 */
const { withAppBuildGradle } = require('expo/config-plugins');

const RELEASE_BLOCK = `
        release {
            if (System.getenv('LANCE_UPLOAD_STORE_FILE')) {
                storeFile file(System.getenv('LANCE_UPLOAD_STORE_FILE'))
                storePassword System.getenv('LANCE_UPLOAD_STORE_PASSWORD')
                keyAlias System.getenv('LANCE_UPLOAD_KEY_ALIAS')
                keyPassword System.getenv('LANCE_UPLOAD_KEY_PASSWORD')
            }
        }`;

function apply(src) {
  if (src.includes('LANCE_UPLOAD_STORE_FILE')) return src;
  let out = src.replace(/signingConfigs\s*\{/, (m) => m + RELEASE_BLOCK);
  // dentro de buildTypes.release: troca a chave de debug pela de envio (se houver)
  out = out.replace(/(buildTypes\s*\{[\s\S]*?release\s*\{[\s\S]*?)signingConfig signingConfigs\.debug/, (_m, before) =>
    `${before}signingConfig System.getenv('LANCE_UPLOAD_STORE_FILE') ? signingConfigs.release : signingConfigs.debug`,
  );
  if (!out.includes("signingConfigs.release : signingConfigs.debug")) throw new Error('withReleaseSigning: não achei o buildTypes.release no build.gradle');
  return out;
}

module.exports = function withReleaseSigning(config) {
  return withAppBuildGradle(config, (c) => {
    c.modResults.contents = apply(c.modResults.contents);
    return c;
  });
};
module.exports.apply = apply;
