import { SymbolView } from 'expo-symbols';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BottomTabInset, MaxContentWidth, Spacing } from '@/constants/theme';
import { useHermesClient } from '@/hooks/use-hermes-client';
import { useTheme } from '@/hooks/use-theme';

// Navegador de arquivos = v1.1. O file browser real depende do dashboard do
// Hermes (:9119, auth própria), que o instalador v1 ainda não expõe. Por ora
// mostramos um estado claro de "em breve" em vez de endpoints caseiros.
export default function FilesScreen() {
  const theme = useTheme();
  const hermes = useHermesClient();

  if (hermes.connectionStatus !== 'connected') {
    return (
      <ThemedView style={styles.centerContainer}>
        <SymbolView name="folder" size={48} tintColor={theme.textSecondary} />
        <ThemedText style={styles.centerText} themeColor="textSecondary">
          Conecte-se a uma instancia Hermes para acessar os arquivos.
        </ThemedText>
      </ThemedView>
    );
  }

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <ThemedView type="backgroundElement" style={[styles.card, { borderColor: theme.border }]}>
            <View style={[styles.iconWrap, { backgroundColor: theme.accentSoft }]}>
              <SymbolView name="folder.badge.gearshape" size={28} tintColor={theme.accent} />
            </View>
            <ThemedText type="subtitle" style={styles.cardTitle}>
              Arquivos chegam na v1.1
            </ThemedText>
            <ThemedText themeColor="textSecondary" style={styles.body}>
              O navegador de arquivos (listar, enviar e baixar do workspace do agente) depende do
              dashboard do Hermes e vai chegar numa proxima versao. Por enquanto, use o Chat para
              pedir ao agente que leia, crie ou edite arquivos por voce.
            </ThemedText>
            <View style={[styles.badge, { borderColor: theme.border }]}>
              <ThemedText type="small" themeColor="textSecondary">
                Em breve
              </ThemedText>
            </View>
          </ThemedView>
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  safeArea: {
    flex: 1,
  },
  centerContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.four,
    gap: Spacing.two,
  },
  centerText: {
    textAlign: 'center',
    maxWidth: 280,
    fontSize: 16,
    lineHeight: 24,
  },
  content: {
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.four,
    paddingBottom: BottomTabInset + Spacing.five,
  },
  card: {
    borderWidth: 1,
    borderRadius: 8,
    padding: Spacing.four,
    gap: Spacing.three,
    alignItems: 'flex-start',
  },
  iconWrap: {
    width: 56,
    height: 56,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardTitle: {
    fontSize: 26,
    lineHeight: 32,
  },
  body: {
    fontSize: 16,
    lineHeight: 24,
  },
  badge: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: Spacing.three,
    paddingVertical: 4,
  },
});
