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
            contentStyle: { backgroundColor: colors.bg },
          }}
        >
          <Stack.Screen name="index" options={{ title: 'Lance' }} />
          <Stack.Screen name="login" options={{ title: 'Entrar' }} />
          <Stack.Screen name="game/new" options={{ title: 'Novo jogo' }} />
          <Stack.Screen name="game/[id]/record" options={{ headerShown: false, orientation: 'landscape' }} />
          <Stack.Screen name="channel" options={{ title: 'Meu canal' }} />
          <Stack.Screen name="clip/[id]" options={{ title: 'Corte' }} />
        </Stack>
      </SessionProvider>
    </SafeAreaProvider>
  );
}
