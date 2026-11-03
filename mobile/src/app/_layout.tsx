import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { SessionProvider } from '../state/session';
import { colors } from '../theme';

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <SessionProvider>
        <StatusBar style="light" />
        <Stack
          screenOptions={{
            headerStyle: { backgroundColor: colors.bg },
            headerTintColor: colors.fg,
            headerTitleStyle: { fontWeight: '800' },
            headerShadowVisible: false,
            contentStyle: { backgroundColor: colors.bg },
            animation: 'slide_from_right',
          }}
        >
          <Stack.Screen name="index" options={{ headerShown: false }} />
          <Stack.Screen name="login" options={{ headerShown: false }} />
          <Stack.Screen name="game/new" options={{ title: 'Novo jogo' }} />
          <Stack.Screen name="game/[id]/record" options={{ headerShown: false, animation: 'fade' }} />
          <Stack.Screen name="channel" options={{ title: 'Meu canal' }} />
          <Stack.Screen name="clip/[id]" options={{ title: 'Corte' }} />
          <Stack.Screen name="plans" options={{ title: 'Planos' }} />
          <Stack.Screen name="pix/[id]" options={{ title: 'Pagar com Pix' }} />
        </Stack>
      </SessionProvider>
    </SafeAreaProvider>
  );
}
