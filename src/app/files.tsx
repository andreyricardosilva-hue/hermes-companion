import { SymbolView } from 'expo-symbols';
import React from 'react';
import { ActivityIndicator, Alert, Image, Modal, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BottomTabInset, MaxContentWidth, Spacing } from '@/constants/theme';
import { useHermesClient } from '@/hooks/use-hermes-client';
import { type FsEntry, useHermesFiles } from '@/hooks/use-hermes-files';
import { useTheme } from '@/hooks/use-theme';

// Navegador de arquivos do workspace do agente, via dashboard do Hermes (:9119,
// /api/fs/*). Precisa de um perfil pareado com um instalador que já habilita o
// dashboard (du/dk no deep link) — ver hooks/use-hermes-files.ts.
export default function FilesScreen() {
  const theme = useTheme();
  const hermes = useHermesClient();
  const files = useHermesFiles();

  const [currentPath, setCurrentPath] = React.useState<string | null>(null);
  const [history, setHistory] = React.useState<string[]>([]);
  const [entries, setEntries] = React.useState<FsEntry[]>([]);
  const [loading, setLoading] = React.useState(false);
  const [loadError, setLoadError] = React.useState<string | null>(null);

  const [viewerPath, setViewerPath] = React.useState<string | null>(null);
  const [viewerLoading, setViewerLoading] = React.useState(false);
  const [viewerText, setViewerText] = React.useState('');
  const [viewerImage, setViewerImage] = React.useState<string | null>(null);
  const [viewerBinary, setViewerBinary] = React.useState(false);
  const [viewerDirty, setViewerDirty] = React.useState(false);
  const [saving, setSaving] = React.useState(false);

  const connected = hermes.connectionStatus === 'connected';
  const ready = connected && files.available;

  React.useEffect(() => {
    if (!ready) return;
    (async () => {
      try {
        const { cwd } = await files.getDefaultCwd();
        setCurrentPath(cwd);
      } catch (e: any) {
        setLoadError(e?.message || 'Falha ao localizar o workspace do agente.');
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, hermes.activeProfile]);

  React.useEffect(() => {
    if (!currentPath) return;
    loadDir(currentPath);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentPath]);

  async function loadDir(path: string) {
    setLoading(true);
    setLoadError(null);
    try {
      const result = await files.listDir(path);
      if (result.error) {
        setLoadError(`Não foi possível listar esta pasta (${result.error}).`);
        setEntries([]);
      } else {
        setEntries(result.entries);
      }
    } catch (e: any) {
      setLoadError(e?.message || 'Falha ao listar a pasta.');
      setEntries([]);
    } finally {
      setLoading(false);
    }
  }

  function openEntry(entry: FsEntry) {
    if (entry.isDirectory) {
      if (currentPath) setHistory((h) => [...h, currentPath]);
      setCurrentPath(entry.path);
      return;
    }
    openFile(entry.path);
  }

  function goBack() {
    setHistory((h) => {
      if (h.length === 0) return h;
      const next = [...h];
      const prev = next.pop()!;
      setCurrentPath(prev);
      return next;
    });
  }

  async function openFile(path: string) {
    setViewerPath(path);
    setViewerLoading(true);
    setViewerText('');
    setViewerImage(null);
    setViewerBinary(false);
    setViewerDirty(false);
    try {
      const result = await files.readText(path);
      if (result.binary) {
        setViewerBinary(true);
        if (/^image\//.test(result.mimeType)) {
          try {
            const { dataUrl } = await files.readDataUrl(path);
            setViewerImage(dataUrl);
          } catch {
            /* sem preview, mostra só o aviso de binário */
          }
        }
      } else {
        setViewerText(result.text);
      }
    } catch (e: any) {
      Alert.alert('Erro ao abrir arquivo', e?.message || 'Falha ao ler o arquivo.');
      setViewerPath(null);
    } finally {
      setViewerLoading(false);
    }
  }

  async function saveFile() {
    if (!viewerPath) return;
    setSaving(true);
    try {
      await files.writeText(viewerPath, viewerText);
      setViewerDirty(false);
    } catch (e: any) {
      Alert.alert('Erro ao salvar', e?.message || 'Falha ao salvar o arquivo.');
    } finally {
      setSaving(false);
    }
  }

  function closeViewer() {
    if (viewerDirty) {
      Alert.alert('Descartar alterações?', 'Você editou este arquivo e não salvou.', [
        { text: 'Continuar editando', style: 'cancel' },
        { text: 'Descartar', style: 'destructive', onPress: () => setViewerPath(null) },
      ]);
      return;
    }
    setViewerPath(null);
  }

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

  if (!files.available) {
    return (
      <ThemedView style={styles.container}>
        <SafeAreaView style={styles.safeArea}>
          <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
            <ThemedView type="backgroundElement" style={[styles.card, { borderColor: theme.border }]}>
              <View style={[styles.iconWrap, { backgroundColor: theme.accentSoft }]}>
                <SymbolView name="folder.badge.gearshape" size={28} tintColor={theme.accent} />
              </View>
              <ThemedText type="subtitle" style={styles.cardTitle}>
                Arquivos indisponivel neste perfil
              </ThemedText>
              <ThemedText themeColor="textSecondary" style={styles.body}>
                Este perfil foi pareado com uma versão do instalador sem a aba Arquivos habilitada (ou com
                --no-files). Rode o instalador de novo na máquina do seu Hermes e reescaneie o QR pra habilitar.
              </ThemedText>
            </ThemedView>
          </ScrollView>
        </SafeAreaView>
      </ThemedView>
    );
  }

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea} edges={['top']}>
        <View style={[styles.header, { borderColor: theme.border }]}>
          <Pressable onPress={goBack} disabled={history.length === 0} hitSlop={10}>
            <SymbolView
              name="chevron.left"
              size={20}
              tintColor={history.length === 0 ? theme.textSecondary : theme.accent}
            />
          </Pressable>
          <ThemedText type="smallBold" numberOfLines={1} style={styles.pathText}>
            {currentPath || '...'}
          </ThemedText>
          <Pressable onPress={() => currentPath && loadDir(currentPath)} hitSlop={10}>
            <SymbolView name="arrow.clockwise" size={18} tintColor={theme.textSecondary} />
          </Pressable>
        </View>

        {loading ? (
          <View style={styles.centerFill}>
            <ActivityIndicator color={theme.accent} />
          </View>
        ) : loadError ? (
          <View style={styles.centerFill}>
            <ThemedText themeColor="textSecondary" style={styles.centerText}>
              {loadError}
            </ThemedText>
          </View>
        ) : (
          <ScrollView contentContainerStyle={styles.list}>
            {entries.length === 0 ? (
              <ThemedText themeColor="textSecondary" style={styles.emptyText}>
                Pasta vazia.
              </ThemedText>
            ) : (
              entries.map((entry) => (
                <Pressable
                  key={entry.path}
                  style={[styles.row, { borderColor: theme.border }]}
                  onPress={() => openEntry(entry)}
                >
                  <SymbolView
                    name={entry.isDirectory ? 'folder.fill' : 'doc.text'}
                    size={20}
                    tintColor={entry.isDirectory ? theme.accent : theme.textSecondary}
                  />
                  <ThemedText numberOfLines={1} style={styles.rowText}>
                    {entry.name}
                  </ThemedText>
                  {entry.isDirectory && (
                    <SymbolView name="chevron.right" size={14} tintColor={theme.textSecondary} />
                  )}
                </Pressable>
              ))
            )}
          </ScrollView>
        )}
      </SafeAreaView>

      <Modal visible={viewerPath !== null} animationType="slide" onRequestClose={closeViewer}>
        <ThemedView style={styles.container}>
          <SafeAreaView style={styles.safeArea}>
            <View style={[styles.header, { borderColor: theme.border }]}>
              <Pressable onPress={closeViewer} hitSlop={10}>
                <SymbolView name="xmark" size={20} tintColor={theme.textSecondary} />
              </Pressable>
              <ThemedText type="smallBold" numberOfLines={1} style={styles.pathText}>
                {viewerPath?.split('/').pop() || ''}
              </ThemedText>
              {viewerDirty ? (
                <Pressable onPress={saveFile} disabled={saving} hitSlop={10}>
                  {saving ? (
                    <ActivityIndicator size="small" color={theme.accent} />
                  ) : (
                    <SymbolView name="checkmark.circle.fill" size={20} tintColor={theme.accent} />
                  )}
                </Pressable>
              ) : (
                <View style={{ width: 20 }} />
              )}
            </View>

            {viewerLoading ? (
              <View style={styles.centerFill}>
                <ActivityIndicator color={theme.accent} />
              </View>
            ) : viewerImage ? (
              <ScrollView
                contentContainerStyle={styles.imageWrap}
                minimumZoomScale={1}
                maximumZoomScale={4}
              >
                <Image source={{ uri: viewerImage }} style={styles.image} resizeMode="contain" />
              </ScrollView>
            ) : viewerBinary ? (
              <View style={styles.centerFill}>
                <SymbolView name="doc.questionmark" size={40} tintColor={theme.textSecondary} />
                <ThemedText themeColor="textSecondary" style={styles.centerText}>
                  Arquivo binario — sem preview disponivel.
                </ThemedText>
              </View>
            ) : (
              <TextInput
                style={[styles.editor, { color: theme.text }]}
                value={viewerText}
                onChangeText={(t) => {
                  setViewerText(t);
                  setViewerDirty(true);
                }}
                multiline
                autoCapitalize="none"
                autoCorrect={false}
                textAlignVertical="top"
              />
            )}
          </SafeAreaView>
        </ThemedView>
      </Modal>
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
  centerFill: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.two,
    padding: Spacing.four,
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
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.three,
    borderBottomWidth: 1,
  },
  pathText: {
    flex: 1,
    fontSize: 13,
  },
  list: {
    paddingBottom: BottomTabInset + Spacing.five,
  },
  emptyText: {
    textAlign: 'center',
    marginTop: Spacing.six,
    fontSize: 15,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.three,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  rowText: {
    flex: 1,
    fontSize: 15,
  },
  editor: {
    flex: 1,
    padding: Spacing.four,
    fontSize: 14,
    fontFamily: 'SpaceMono',
  },
  imageWrap: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  image: {
    width: '100%',
    height: 400,
  },
});
