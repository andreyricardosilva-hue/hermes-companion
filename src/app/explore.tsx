import { SymbolView } from 'expo-symbols';
import React from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ExternalLink } from '@/components/external-link';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BottomTabInset, MaxContentWidth, Spacing } from '@/constants/theme';
import { useHermesClient } from '@/hooks/use-hermes-client';
import { useTheme } from '@/hooks/use-theme';

const roadmap = [
  'Conectar em qualquer Hermes escaneando o QR do instalador — sem login.',
  'Conversar com streaming, gerenciar sessoes, modelos e skills.',
  'Navegador de arquivos e logs ao vivo (v1.1).',
  'Codigo aberto para auditoria, forks e contribuicoes.',
];

/** Normaliza payloads variados (OpenAI list, {skills:[]}, array) em nomes. */
function extractNames(data: any): string[] {
  const arr = Array.isArray(data)
    ? data
    : data?.data || data?.models || data?.skills || data?.toolsets || [];
  if (!Array.isArray(arr)) return [];
  return arr
    .map((x: any) => (typeof x === 'string' ? x : x?.id || x?.name || x?.slug))
    .filter((x: any): x is string => typeof x === 'string' && x.length > 0);
}

export default function ProjectScreen() {
  const theme = useTheme();
  const hermes = useHermesClient();

  const [models, setModels] = React.useState<string[]>([]);
  const [skills, setSkills] = React.useState<string[]>([]);
  const [loading, setLoading] = React.useState(false);

  const connected = hermes.connectionStatus === 'connected';

  React.useEffect(() => {
    if (connected) loadSystem();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connected, hermes.activeProfile]);

  async function loadSystem() {
    setLoading(true);
    try {
      const [m, s] = await Promise.allSettled([
        hermes.request('GET', '/v1/models'),
        hermes.request('GET', '/v1/skills'),
      ]);
      if (m.status === 'fulfilled') setModels(extractNames(m.value));
      if (s.status === 'fulfilled') setSkills(extractNames(s.value));
    } catch (e) {
      console.error('Error loading system info', e);
    } finally {
      setLoading(false);
    }
  }

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <View style={styles.header}>
            <ThemedText type="title" style={styles.title}>
              Hermes para a comunidade.
            </ThemedText>
            <ThemedText themeColor="textSecondary" style={styles.description}>
              Companion open source do Hermes Agent. Conecte ao seu proprio Hermes, onde quer que ele
              esteja, e gerencie tudo direto do celular.
            </ThemedText>
          </View>

          {/* Sistema ao vivo (quando conectado) */}
          {connected && (
            <ThemedView type="backgroundElement" style={[styles.card, { borderColor: theme.border }]}>
              <ThemedText type="subtitle" style={styles.cardTitle}>
                Sistema
              </ThemedText>

              {loading ? (
                <ActivityIndicator color={theme.accent} />
              ) : (
                <>
                  <ThemedText type="smallBold" themeColor="textSecondary">
                    Modelos {models.length > 0 ? `(${models.length})` : ''}
                  </ThemedText>
                  <View style={styles.chips}>
                    {models.length > 0 ? (
                      models.slice(0, 24).map((m) => (
                        <View key={m} style={[styles.chip, { backgroundColor: theme.accentSoft }]}>
                          <ThemedText type="small" themeColor="accent">
                            {m}
                          </ThemedText>
                        </View>
                      ))
                    ) : (
                      <ThemedText type="small" themeColor="textSecondary">
                        Nenhum modelo reportado.
                      </ThemedText>
                    )}
                  </View>

                  <ThemedText type="smallBold" themeColor="textSecondary" style={{ marginTop: Spacing.two }}>
                    Skills {skills.length > 0 ? `(${skills.length})` : ''}
                  </ThemedText>
                  <View style={styles.chips}>
                    {skills.length > 0 ? (
                      skills.slice(0, 24).map((s) => (
                        <View key={s} style={[styles.chip, { backgroundColor: theme.backgroundSelected }]}>
                          <ThemedText type="small">{s}</ThemedText>
                        </View>
                      ))
                    ) : (
                      <ThemedText type="small" themeColor="textSecondary">
                        Nenhuma skill reportada.
                      </ThemedText>
                    )}
                  </View>
                </>
              )}
            </ThemedView>
          )}

          {/* Logs ao vivo — v1.1 */}
          <ThemedView type="backgroundElement" style={[styles.card, { borderColor: theme.border }]}>
            <View style={styles.rowBetween}>
              <ThemedText type="subtitle" style={styles.cardTitle}>
                Logs ao vivo
              </ThemedText>
              <View style={[styles.badge, { borderColor: theme.border }]}>
                <ThemedText type="small" themeColor="textSecondary">
                  v1.1
                </ThemedText>
              </View>
            </View>
            <ThemedText type="small" themeColor="textSecondary">
              Logs e estatisticas em tempo real chegam numa proxima versao (dependem do dashboard do
              Hermes).
            </ThemedText>
          </ThemedView>

          {/* Roadmap / open source */}
          <ThemedView type="backgroundElement" style={[styles.card, { borderColor: theme.border }]}>
            <ThemedText type="subtitle" style={styles.cardTitle}>
              Roadmap
            </ThemedText>
            <View style={styles.list}>
              {roadmap.map((item, index) => (
                <View key={item} style={styles.listItem}>
                  <View style={[styles.index, { backgroundColor: theme.accentSoft }]}>
                    <ThemedText type="smallBold" themeColor="accent">
                      {index + 1}
                    </ThemedText>
                  </View>
                  <ThemedText style={styles.listText}>{item}</ThemedText>
                </View>
              ))}
            </View>
          </ThemedView>

          <ExternalLink href="https://github.com/NousResearch/hermes-agent" asChild>
            <Pressable style={({ pressed }) => [styles.linkPress, pressed && styles.pressed]}>
              <ThemedView style={[styles.githubButton, { backgroundColor: theme.accent }]}>
                <SymbolView name="arrow.up.right.square" tintColor="#FFFFFF" size={18} />
                <ThemedText type="smallBold" style={styles.githubText}>
                  Abrir Hermes Agent
                </ThemedText>
              </ThemedView>
            </Pressable>
          </ExternalLink>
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
  content: {
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.four,
    paddingBottom: BottomTabInset + Spacing.five,
    gap: Spacing.four,
  },
  header: {
    gap: Spacing.three,
  },
  title: {
    maxWidth: 760,
  },
  description: {
    fontSize: 18,
    lineHeight: 28,
    maxWidth: 760,
  },
  card: {
    borderWidth: 1,
    borderRadius: 8,
    padding: Spacing.three,
    gap: Spacing.two,
  },
  cardTitle: {
    fontSize: 26,
    lineHeight: 32,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  badge: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: Spacing.two,
    paddingVertical: 2,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.one,
  },
  chip: {
    borderRadius: 999,
    paddingHorizontal: Spacing.two,
    paddingVertical: 4,
  },
  list: {
    gap: Spacing.two,
  },
  listItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.two,
  },
  index: {
    width: 30,
    height: 30,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  listText: {
    flex: 1,
    lineHeight: 24,
  },
  linkPress: {
    alignSelf: 'stretch',
  },
  githubButton: {
    minHeight: 56,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: Spacing.two,
  },
  githubText: {
    color: '#FFFFFF',
  },
  pressed: {
    opacity: 0.72,
  },
});
