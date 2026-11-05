import { Barlow_400Regular } from '@expo-google-fonts/barlow/400Regular';
import { Barlow_500Medium } from '@expo-google-fonts/barlow/500Medium';
import { Barlow_600SemiBold } from '@expo-google-fonts/barlow/600SemiBold';
import { BarlowCondensed_600SemiBold } from '@expo-google-fonts/barlow-condensed/600SemiBold';
import { BarlowCondensed_700Bold } from '@expo-google-fonts/barlow-condensed/700Bold';
import { BarlowCondensed_800ExtraBold_Italic } from '@expo-google-fonts/barlow-condensed/800ExtraBold_Italic';
import { useFonts } from 'expo-font';
import { router, Stack, type ErrorBoundaryProps } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Pressable, Text, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { SessionProvider } from '../state/session';
import { colors, fonts, themeMode } from '../theme';

/** Se uma tela quebrar, mostra uma saída em vez de fechar o app. */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg, justifyContent: 'center', padding: 24, gap: 12 }}>
      <Text style={{ color: colors.fg, fontSize: 22, fontWeight: '700' }}>Algo deu errado</Text>
      <Text style={{ color: colors.muted, fontSize: 15 }}>Seus jogos e cortes continuam salvos. Tente de novo.</Text>
      <Text style={{ color: colors.faint, fontSize: 12 }} numberOfLines={3}>
        {error.message}
      </Text>
      <Pressable onPress={() => void retry()} style={{ backgroundColor: colors.accent, borderRadius: 8, padding: 14, alignItems: 'center' }}>
        <Text style={{ color: colors.accentInk, fontSize: 16, fontWeight: '700' }}>TENTAR DE NOVO</Text>
      </Pressable>
      <Pressable onPress={() => router.replace('/')} style={{ padding: 14, alignItems: 'center' }}>
        <Text style={{ color: colors.fg, fontSize: 15 }}>Voltar ao início</Text>
      </Pressable>
    </View>
  );
}

export default function RootLayout() {
  const [loaded] = useFonts({
    Barlow_400Regular,
    Barlow_500Medium,
    Barlow_600SemiBold,
    BarlowCondensed_600SemiBold,
    BarlowCondensed_700Bold,
    BarlowCondensed_800ExtraBold_Italic,
  });
  if (!loaded) return <View style={{ flex: 1, backgroundColor: colors.bg }} />;

  return (
    <SafeAreaProvider>
      <SessionProvider>
        <StatusBar style={themeMode === 'light' ? 'dark' : 'light'} />
        <Stack
          screenOptions={{
            headerStyle: { backgroundColor: colors.bg },
            headerTintColor: colors.fg,
            headerTitleStyle: { fontFamily: fonts.heading, fontSize: 20 },
            headerShadowVisible: false,
            contentStyle: { backgroundColor: colors.bg },
            animation: 'slide_from_right',
          }}
        >
          <Stack.Screen name="index" options={{ headerShown: false }} />
          <Stack.Screen name="login" options={{ headerShown: false }} />
          <Stack.Screen name="signup" options={{ title: 'CADASTRO' }} />
          <Stack.Screen name="game/new" options={{ title: 'NOVO JOGO' }} />
          <Stack.Screen name="game/[id]/index" options={{ title: 'JOGO' }} />
          <Stack.Screen name="game/[id]/record" options={{ headerShown: false, animation: 'fade' }} />
          <Stack.Screen name="channel" options={{ title: 'CORTES' }} />
          <Stack.Screen name="clip/[id]" options={{ title: 'CORTE' }} />
          <Stack.Screen name="plans" options={{ title: 'PLANOS' }} />
          <Stack.Screen name="pix/[id]" options={{ title: 'PIX' }} />
          <Stack.Screen name="live-help" options={{ title: 'COMO FAZER A LIVE' }} />
          <Stack.Screen name="welcome" options={{ headerShown: false, animation: 'fade' }} />
          <Stack.Screen name="help" options={{ title: 'COMO USAR' }} />
          <Stack.Screen name="settings" options={{ title: 'AJUSTES DA GRAVAÇÃO' }} />
          <Stack.Screen name="profile" options={{ title: 'PERFIL' }} />
          <Stack.Screen name="legal" options={{ title: 'PRIVACIDADE' }} />
          <Stack.Screen name="delete-account" options={{ title: 'EXCLUIR CONTA' }} />
        </Stack>
      </SessionProvider>
    </SafeAreaProvider>
  );
}
