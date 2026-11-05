/**
 * Configuração dinâmica por cima do app.json.
 *
 * - APK de teste (padrão): contas de teste e atalhos ligados.
 * - Versão da loja: LANCE_RELEASE=1 e LANCE_VERSION_CODE=<número> (o workflow
 *   android-release.yml faz isso). Desliga as ferramentas de teste e o tráfego
 *   sem HTTPS, e usa a chave de envio do Google Play (plugins/withReleaseSigning).
 */
module.exports = ({ config }) => {
  const release = process.env.LANCE_RELEASE === '1';
  const versionCode = Number(process.env.LANCE_VERSION_CODE || 1);
  const plugins = (config.plugins || []).map((p) =>
    Array.isArray(p) && p[0] === 'expo-build-properties'
      ? ['expo-build-properties', { ...p[1], android: { ...(p[1] && p[1].android), usesCleartextTraffic: !release } }]
      : p,
  );
  return {
    ...config,
    android: {
      ...config.android,
      versionCode,
      // a loja não precisa da janela sobreposta (só o modo de desenvolvimento usa)
      blockedPermissions: release ? ['android.permission.SYSTEM_ALERT_WINDOW'] : [],
    },
    plugins: [...plugins, './plugins/withReleaseSigning'],
    extra: { ...config.extra, release },
  };
};
