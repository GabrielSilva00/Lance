/**
 * Notificações do celular: corte pronto com o app em segundo plano, aviso do
 * fim do teste grátis e lembretes. (A notificação fixa "Gravando o jogo" com
 * o botão CORTAR vem do serviço nativo da câmera.)
 */
import * as Notifications from 'expo-notifications';
import { AppState, Platform } from 'react-native';

let ready = false;

async function setup() {
  if (ready) return;
  ready = true;
  Notifications.setNotificationHandler({
    // com o app aberto, o próprio app mostra o aviso na tela
    handleNotification: async () => ({ shouldShowBanner: false, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
  });
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('lance', {
      name: 'Cortes e avisos',
      importance: Notifications.AndroidImportance.DEFAULT,
      lightColor: '#F5C000',
    });
  }
}

/** Pede permissão (Android 13+). Devolve se pode notificar. */
export async function ensureNotifyPermission(): Promise<boolean> {
  try {
    await setup();
    const cur = await Notifications.getPermissionsAsync();
    if (cur.granted) return true;
    if (!cur.canAskAgain) return false;
    return (await Notifications.requestPermissionsAsync()).granted;
  } catch {
    return false;
  }
}

/** Mostra agora, só se o app não estiver na tela. */
export async function notifyInBackground(title: string, body: string) {
  if (AppState.currentState === 'active') return;
  try {
    await setup();
    await Notifications.scheduleNotificationAsync({ content: { title, body }, trigger: null });
  } catch {
    // sem permissão: ignora
  }
}

const TRIAL_ID = 'lance-fim-do-teste';

/** Avisa um dia antes do fim do Pro grátis. */
export async function scheduleTrialReminder(trialEndsAt: number | null) {
  try {
    await setup();
    await Notifications.cancelScheduledNotificationAsync(TRIAL_ID).catch(() => {});
    if (!trialEndsAt) return;
    const at = trialEndsAt - 24 * 60 * 60 * 1000;
    if (at <= Date.now()) return;
    await Notifications.scheduleNotificationAsync({
      identifier: TRIAL_ID,
      content: { title: 'Seu Pro grátis acaba amanhã', body: 'Assine para continuar com a live, voz "Corta!", escudos e mais.' },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(at), channelId: 'lance' },
    });
  } catch {
    // ignora
  }
}
