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

interface SkillInfo {
  name: string;
  description?: string;
  category?: string;
}

/** Como extractNames, mas preserva description/category (GET /v1/skills). */
function extractSkills(data: any): SkillInfo[] {
  const arr = Array.isArray(data) ? data : data?.data || [];
  if (!Array.isArray(arr)) return [];
  return arr
    .map((x: any): SkillInfo | null => {
      if (typeof x === 'string') return { name: x };
      const name = x?.id || x?.name || x?.slug;
      if (typeof name !== 'string' || !name) return null;
      return { name, description: x?.description, category: x?.category };
    })
    .filter((x: SkillInfo | null): x is SkillInfo => x !== null);
}

interface ToolsetInfo {
  name: string;
  label?: string;
  description?: string;
  enabled: boolean;
  configured?: boolean;
  tools: string[];
}

/** GET /v1/toolsets — somente leitura (a API não expõe toggle de ativação). */
function extractToolsets(data: any): ToolsetInfo[] {
  const arr = Array.isArray(data?.data) ? data.data : [];
  return arr
    .map((x: any): ToolsetInfo | null => {
      const name = x?.name;
      if (typeof name !== 'string' || !name) return null;
      return {
        name,
        label: x?.label,
        description: x?.description,
        enabled: !!x?.enabled,
        configured: x?.configured,
        tools: Array.isArray(x?.tools) ? x.tools.filter((t: any) => typeof t === 'string') : [],
      };
    })
    .filter((x: ToolsetInfo | null): x is ToolsetInfo => x !== null);
}

export default function ProjectScreen() {
  const theme = useTheme();
  const hermes = useHermesClient();

  const [models, setModels] = React.useState<string[]>([]);
  const [skills, setSkills] = React.useState<SkillInfo[]>([]);
  const [toolsets, setToolsets] = React.useState<ToolsetInfo[]>([]);
  const [loading, setLoading] = React.useState(false);

  const connected = hermes.connectionStatus === 'connected';

  React.useEffect(() => {
    if (connected) loadSystem();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connected, hermes.activeProfile]);

  async function loadSystem() {
    setLoading(true);
    try {
      const [m, s, t] = await Promise.allSettled([
        hermes.request('GET', '/v1/models'),
        hermes.request('GET', '/v1/skills'),
        hermes.request('GET', '/v1/toolsets'),
      ]);
      if (m.status === 'fulfilled') setModels(extractNames(m.value));
      if (s.status === 'fulfilled') setSkills(extractSkills(s.value));
      if (t.status === 'fulfilled') setToolsets(extractToolsets(t.value));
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
                  {skills.length > 0 ? (
                    <View style={styles.list}>
                      {skills.slice(0, 30).map((s) => (
                        <View key={s.name} style={[styles.skillRow, { borderColor: theme.border }]}>
                          <View style={{ flex: 1 }}>
                            <ThemedText type="smallBold">{s.name}</ThemedText>
                            {!!s.description && (
                              <ThemedText type="small" themeColor="textSecondary" numberOfLines={2}>
                                {s.description}
                              </ThemedText>
                            )}
                          </View>
                          {!!s.category && (
                            <View style={[styles.badge, { borderColor: theme.border }]}>
                              <ThemedText type="small" themeColor="textSecondary">{s.category}</ThemedText>
                            </View>
                          )}
                        </View>
                      ))}
                    </View>
                  ) : (
                    <ThemedText type="small" themeColor="textSecondary">
                      Nenhuma skill reportada.
                    </ThemedText>
                  )}
                </>
              )}
            </ThemedView>
          )}

          {/* Tools/toolsets — somente leitura (a API do Hermes Agent hoje não
              expõe habilitar/desabilitar via HTTP, só listar o que já está
              configurado no servidor). */}
          {connected && !loading && (
            <ThemedView type="backgroundElement" style={[styles.card, { borderColor: theme.border }]}>
              <ThemedText type="subtitle" style={styles.cardTitle}>
                Tools
              </ThemedText>
              {toolsets.length > 0 ? (
                <View style={styles.list}>
                  {toolsets.map((ts) => (
                    <View key={ts.name} style={[styles.skillRow, { borderColor: theme.border }]}>
                      <View style={{ flex: 1 }}>
                        <ThemedText type="smallBold">{ts.label || ts.name}</ThemedText>
                        {!!ts.description && (
                          <ThemedText type="small" themeColor="textSecondary" numberOfLines={2}>
                            {ts.description}
                          </ThemedText>
                        )}
                        {ts.tools.length > 0 && (
                          <ThemedText type="small" themeColor="textSecondary" numberOfLines={1} style={{ marginTop: 2 }}>
                            {ts.tools.join(' · ')}
                          </ThemedText>
                        )}
                      </View>
                      <View
                        style={[
                          styles.badge,
                          { borderColor: ts.enabled ? theme.success : theme.border },
                        ]}>
                        <ThemedText type="small" style={{ color: ts.enabled ? theme.success : theme.textSecondary }}>
                          {ts.enabled ? 'Ativo' : 'Inativo'}
                        </ThemedText>
                      </View>
                    </View>
                  ))}
                </View>
              ) : (
                <ThemedText type="small" themeColor="textSecondary">
                  Nenhum toolset reportado.
                </ThemedText>
              )}
              <ThemedText type="small" themeColor="textSecondary" style={{ marginTop: Spacing.one }}>
                Ativar ou desativar toolsets ainda é feito no servidor (hermes tools) — o app mostra o
                estado atual.
              </ThemedText>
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
  skillRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.two,
    padding: Spacing.two,
    borderRadius: 8,
    borderWidth: 1,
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
