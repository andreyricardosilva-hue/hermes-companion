import { DarkTheme, DefaultTheme, ThemeProvider } from '@react-navigation/native';
import * as Linking from 'expo-linking';
import React from 'react';
import { Alert, useColorScheme } from 'react-native';

import { AnimatedSplashOverlay } from '@/components/animated-icon';
import AppTabs from '@/components/app-tabs';
import { pairProfile } from '@/hooks/use-hermes-client';
import { decodePairLink, isPairLink } from '@/lib/pairing';

// Pareamento por deep link: quando o QR é lido pela câmera do SO (ou um link
// hermes-agent://pair?... é aberto), o app já entra conectado.
function useDeepLinkPairing() {
  React.useEffect(() => {
    async function handle(url: string | null) {
      if (!url || !isPairLink(url)) return;
      const payload = decodePairLink(url);
      if (!payload) return;
      try {
        await pairProfile(payload);
        Alert.alert('Pareado!', 'Instancia Hermes conectada com sucesso.');
      } catch (e: any) {
        Alert.alert('Erro', e?.message || 'Falha ao parear.');
      }
    }
    Linking.getInitialURL().then(handle);
    const sub = Linking.addEventListener('url', (e) => handle(e.url));
    return () => sub.remove();
  }, []);
}

export default function TabLayout() {
  const colorScheme = useColorScheme();
  useDeepLinkPairing();
  return (
    <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
      <AnimatedSplashOverlay />
      <AppTabs />
    </ThemeProvider>
  );
}
