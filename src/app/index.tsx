import { SymbolView } from 'expo-symbols';
import { router } from 'expo-router';
import React, { type ComponentProps } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BottomTabInset, MaxContentWidth, Spacing } from '@/constants/theme';
import { QRScannerModal } from '@/components/qr-scanner-modal';
import { newProfileId, pairProfile, useHermesClient } from '@/hooks/use-hermes-client';
import { useTheme } from '@/hooks/use-theme';
import type { PairPayload } from '@/lib/pairing';

type SymbolName = ComponentProps<typeof SymbolView>['name'];

const nativeModules = [
  { label: 'Chat', detail: 'Converse com o agente', icon: 'message', route: '/chat' },
  { label: 'Tarefas', detail: 'Automações agendadas', icon: 'clock', route: '/jobs' },
  { label: 'Drive', detail: 'Arquivos (em breve)', icon: 'folder', route: '/files' },
  { label: 'Projeto', detail: 'Modelos, skills e logs', icon: 'cpu', route: '/explore' },
] satisfies { label: string; detail: string; icon: SymbolName; route: string }[];

/** Extrai o host de uma URL pra exibição compacta. */
function hostOf(url: string): string {
  return url.replace(/^https?:\/\//, '').replace(/\/.*$/, '');
}

export default function AgentScreen() {
  const theme = useTheme();
  const hermes = useHermesClient();

  // Profile Form State
  const [showAddForm, setShowAddForm] = React.useState(false);
  const [manual, setManual] = React.useState(false);
  const [scannerVisible, setScannerVisible] = React.useState(false);
  const [profileName, setProfileName] = React.useState('');
  const [baseUrl, setBaseUrl] = React.useState('');
  const [token, setToken] = React.useState('');

  // Diagnostic states
  const [testLoading, setTestLoading] = React.useState(false);
  const [testResult, setTestResult] = React.useState<string | null>(null);

  React.useEffect(() => {
    // Se não há perfis, abre o fluxo de adição automaticamente.
    setShowAddForm(hermes.profiles.length === 0);
  }, [hermes.profiles.length]);

  async function handleAddProfile() {
    if (!profileName.trim()) {
      Alert.alert('Erro', 'Por favor insira um nome para o perfil.');
      return;
    }
    if (!baseUrl.trim()) {
      Alert.alert('Erro', 'Insira a URL do seu Hermes (mostrada pelo instalador).');
      return;
    }
    if (!token.trim()) {
      Alert.alert('Erro', 'Por favor insira a Chave de Acesso.');
      return;
    }

    const newProfile = {
      id: newProfileId(),
      name: profileName.trim(),
      baseUrl: baseUrl.trim().replace(/\/+$/, ''),
    };

    await hermes.saveProfile(newProfile, token.trim());

    setProfileName('');
    setBaseUrl('');
    setToken('');
    setManual(false);
    setShowAddForm(false);
    Alert.alert('Sucesso', 'Instancia Hermes adicionada e conectada!');
  }

  async function handleScanned(p: PairPayload) {
    setScannerVisible(false);
    try {
      await pairProfile(p);
      setShowAddForm(false);
      setManual(false);
      Alert.alert('Perfil salvo', 'Testando a conexao com o seu Hermes — veja o status no topo do Painel.');
    } catch (e: any) {
      Alert.alert('Erro', e?.message || 'Falha ao parear.');
    }
  }

  async function handleTestConnection() {
    setTestLoading(true);
    setTestResult(null);
    try {
      // Endpoint oficial de saúde do API server.
      const data = await hermes.request('GET', '/health/detailed');
      setTestResult(JSON.stringify(data, null, 2));
      Alert.alert('Sucesso', 'Conexao validada! Hermes esta online.');
    } catch (e: any) {
      console.error(e);
      setTestResult(e.message || 'Erro ao conectar');
      Alert.alert('Erro na conexao', e.message || 'Verifique a URL e a chave de acesso.');
    } finally {
      setTestLoading(false);
    }
  }

  const statusColor =
    hermes.connectionStatus === 'connected'
      ? theme.success
      : hermes.connectionStatus === 'connecting'
        ? theme.accent
        : hermes.connectionStatus === 'error'
          ? theme.warning
          : theme.textSecondary;

  const statusLabel =
    hermes.connectionStatus === 'connected'
      ? 'Conectado'
      : hermes.connectionStatus === 'connecting'
        ? 'Conectando...'
        : hermes.connectionStatus === 'error'
          ? 'Erro'
          : 'Desconectado';

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <ScrollView
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled">

          {/* Header BRANDING */}
          <View style={styles.headerRow}>
            <View style={[styles.brandMark, { backgroundColor: theme.accent }]}>
              <SymbolView name="bolt.horizontal.circle.fill" size={28} tintColor={theme.background} />
            </View>
            <View style={styles.brandCopy}>
              <ThemedText type="smallBold">Hermes Companion</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                Conexao direta ao seu Hermes
              </ThemedText>
            </View>
            {hermes.activeProfile && (
              <View
                style={[
                  styles.statusPill,
                  { borderColor: statusColor, backgroundColor: theme.backgroundSelected },
                ]}>
                <ThemedText type="smallBold" style={{ color: statusColor }}>
                  {statusLabel}
                </ThemedText>
              </View>
            )}
          </View>

          {hermes.connectionStatus === 'error' && hermes.lastError && (
            <ThemedText type="small" style={{ color: theme.warning, paddingHorizontal: Spacing.one }}>
              Nao conectei: {hermes.lastError}
            </ThemedText>
          )}

          {/* LISTA DE PERFIS */}
          {hermes.profiles.length > 0 && !showAddForm && (
            <ThemedView type="backgroundElement" style={[styles.panel, { borderColor: theme.border }]}>
              <View style={styles.panelHeader}>
                <ThemedText type="smallBold" themeColor="textSecondary">Instancias Hermes</ThemedText>
                <Pressable onPress={() => setShowAddForm(true)}>
                  <ThemedText type="smallBold" themeColor="accent">+ Nova Instancia</ThemedText>
                </Pressable>
              </View>

              <View style={styles.profileList}>
                {hermes.profiles.map((p) => {
                  const active = hermes.activeProfile?.id === p.id;
                  return (
                    <Pressable
                      key={p.id}
                      onPress={() => hermes.selectProfile(p.id)}
                      style={[
                        styles.profileRow,
                        { borderColor: theme.border },
                        active && { backgroundColor: theme.backgroundSelected },
                      ]}>
                      <SymbolView
                        name="personalhotspot"
                        size={20}
                        tintColor={active ? theme.accent : theme.textSecondary}
                      />
                      <View style={{ flex: 1 }}>
                        <ThemedText type="smallBold">{p.name}</ThemedText>
                        <ThemedText type="small" themeColor="textSecondary">
                          {hostOf(p.baseUrl)}
                        </ThemedText>
                      </View>
                      {active && (
                        <SymbolView name="checkmark.circle.fill" size={18} tintColor={theme.success} />
                      )}
                    </Pressable>
                  );
                })}
              </View>
            </ThemedView>
          )}

          {/* FLUXO ADICIONAR INSTANCIA */}
          {showAddForm && (
            <ThemedView type="backgroundElement" style={[styles.panel, { borderColor: theme.border }]}>
              <View style={styles.panelHeader}>
                <ThemedText type="subtitle" style={styles.panelTitle}>Nova Instancia</ThemedText>
                {hermes.profiles.length > 0 && (
                  <Pressable onPress={() => setShowAddForm(false)}>
                    <ThemedText type="smallBold" themeColor="textSecondary">Cancelar</ThemedText>
                  </Pressable>
                )}
              </View>

              {/* Opção principal: escanear o QR do instalador */}
              <Pressable
                onPress={() => setScannerVisible(true)}
                style={({ pressed }) => [
                  styles.scanBtn,
                  { backgroundColor: theme.accent },
                  pressed && { opacity: 0.8 },
                ]}>
                <SymbolView name="qrcode.viewfinder" size={20} tintColor={theme.background} />
                <ThemedText type="smallBold" style={{ color: theme.background }}>
                  Escanear QR Code
                </ThemedText>
              </Pressable>
              <ThemedText type="small" themeColor="textSecondary" style={styles.helperText}>
                Rode o instalador do Hermes no seu computador ou servidor — ele mostra um QR pra parear.
              </ThemedText>

              {/* Opção alternativa: manual */}
              <Pressable onPress={() => setManual((m) => !m)} style={styles.manualToggle}>
                <ThemedText type="smallBold" themeColor="accent">
                  {manual ? 'Ocultar entrada manual' : 'Ou inserir manualmente'}
                </ThemedText>
              </Pressable>

              {manual && (
                <>
                  <Field label="Nome da Instancia" value={profileName} onChangeText={setProfileName} placeholder="Ex: Hermes Casa" />
                  <Field
                    label="URL do Hermes (do instalador)"
                    value={baseUrl}
                    onChangeText={setBaseUrl}
                    placeholder="https://xxxx.trycloudflare.com"
                  />
                  <Field
                    label="Chave de Acesso (API key)"
                    value={token}
                    onChangeText={setToken}
                    placeholder="Cole a chave mostrada pelo instalador"
                    secureTextEntry
                  />
                  <Pressable
                    onPress={handleAddProfile}
                    style={({ pressed }) => [
                      styles.saveBtn,
                      { backgroundColor: theme.accent },
                      pressed && { opacity: 0.8 },
                    ]}>
                    <ThemedText type="smallBold" style={{ color: theme.background }}>
                      Conectar e Salvar
                    </ThemedText>
                  </Pressable>
                </>
              )}
            </ThemedView>
          )}

          {/* MODULOS NATIVOS */}
          {hermes.activeProfile && !showAddForm && (
            <>
              <View style={styles.hero}>
                <ThemedText type="title" style={styles.title}>
                  Companion do seu Hermes Agent.
                </ThemedText>
                <ThemedText themeColor="textSecondary" style={styles.description}>
                  Converse com o seu agente e gerencie tudo, conectado diretamente ao seu proprio servidor Hermes.
                </ThemedText>
              </View>

              <ThemedView type="backgroundElement" style={[styles.panel, { borderColor: theme.border }]}>
                <View style={styles.panelHeader}>
                  <ThemedText type="subtitle" style={styles.panelTitle}>Modulos</ThemedText>
                </View>

                <View style={styles.moduleGrid}>
                  {nativeModules.map((item) => (
                    <Pressable
                      key={item.label}
                      onPress={() => router.push(item.route as any)}
                      style={({ pressed }) => [
                        styles.moduleCard,
                        { borderColor: theme.border },
                        pressed && { backgroundColor: theme.backgroundSelected },
                      ]}>
                      <View style={[styles.moduleIcon, { backgroundColor: theme.accentSoft }]}>
                        <SymbolView name={item.icon} size={18} tintColor={theme.accent} />
                      </View>
                      <View style={styles.moduleCopy}>
                        <ThemedText type="smallBold">{item.label}</ThemedText>
                        <ThemedText type="small" themeColor="textSecondary">
                          {item.detail}
                        </ThemedText>
                      </View>
                    </Pressable>
                  ))}
                </View>
              </ThemedView>

              {/* ACOES DE DIAGNOSTICO */}
              <ThemedView type="backgroundElement" style={[styles.panel, { borderColor: theme.border }]}>
                <View style={styles.panelHeader}>
                  <ThemedText type="smallBold" themeColor="textSecondary">Diagnostico</ThemedText>
                </View>
                <View style={styles.actions}>
                  <Pressable
                    onPress={handleTestConnection}
                    disabled={testLoading}
                    style={({ pressed }) => [
                      styles.actionButton,
                      { backgroundColor: theme.accent, borderColor: theme.accent },
                      pressed && { opacity: 0.8 },
                    ]}>
                    {testLoading ? (
                      <ActivityIndicator color={theme.background} />
                    ) : (
                      <SymbolView name="bolt.horizontal.circle" size={18} tintColor={theme.background} />
                    )}
                    <ThemedText type="smallBold" style={{ color: theme.background }}>
                      Testar Conexao
                    </ThemedText>
                  </Pressable>
                  <Pressable
                    onPress={() => hermes.disconnect()}
                    style={({ pressed }) => [
                      styles.actionButton,
                      { backgroundColor: theme.backgroundElement, borderColor: theme.border },
                      pressed && { opacity: 0.8 },
                    ]}>
                    <SymbolView name="power" size={18} tintColor={theme.warning} />
                    <ThemedText type="smallBold" style={{ color: theme.text }}>
                      Desconectar
                    </ThemedText>
                  </Pressable>
                </View>

                {testResult && (
                  <ScrollView style={[styles.resultBox, { backgroundColor: theme.backgroundSelected, borderColor: theme.border }]}>
                    <ThemedText type="code" themeColor="textSecondary">
                      {testResult}
                    </ThemedText>
                  </ScrollView>
                )}
              </ThemedView>
            </>
          )}

        </ScrollView>
        <QRScannerModal
          visible={scannerVisible}
          onClose={() => setScannerVisible(false)}
          onScanned={handleScanned}
        />
      </SafeAreaView>
    </ThemedView>
  );
}

function Field({
  label,
  value,
  onChangeText,
  placeholder,
  secureTextEntry,
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
  secureTextEntry?: boolean;
}) {
  const theme = useTheme();
  return (
    <View style={styles.fieldGroup}>
      <ThemedText type="smallBold">{label}</ThemedText>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={theme.textSecondary}
        autoCapitalize="none"
        autoCorrect={false}
        secureTextEntry={secureTextEntry}
        style={[
          styles.input,
          {
            color: theme.text,
            borderColor: theme.border,
            backgroundColor: theme.background,
          },
        ]}
      />
    </View>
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
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.three,
    paddingBottom: BottomTabInset + Spacing.five,
    gap: Spacing.three,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  brandMark: {
    width: 48,
    height: 48,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandCopy: {
    flex: 1,
    gap: Spacing.half,
  },
  statusPill: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.one,
  },
  panel: {
    borderWidth: 1,
    borderRadius: 8,
    padding: Spacing.three,
    gap: Spacing.three,
  },
  panelHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
  },
  panelTitle: {
    fontSize: 24,
    lineHeight: 30,
  },
  profileList: {
    gap: Spacing.two,
  },
  profileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    padding: Spacing.two,
    borderRadius: 8,
    borderWidth: 1,
  },
  fieldGroup: {
    gap: Spacing.one,
  },
  input: {
    minHeight: 52,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: Spacing.three,
    fontSize: 15,
    fontWeight: '600',
  },
  scanBtn: {
    minHeight: 52,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: Spacing.two,
  },
  helperText: {
    textAlign: 'center',
    lineHeight: 18,
    marginTop: -Spacing.two,
  },
  manualToggle: {
    alignItems: 'center',
    paddingVertical: Spacing.one,
  },
  saveBtn: {
    minHeight: 52,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: Spacing.two,
  },
  hero: {
    gap: Spacing.two,
    paddingTop: Spacing.one,
  },
  title: {
    maxWidth: 760,
    fontSize: 38,
    lineHeight: 42,
  },
  description: {
    fontSize: 17,
    lineHeight: 26,
    maxWidth: 760,
  },
  moduleGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  moduleCard: {
    minWidth: 260,
    flex: 1,
    borderWidth: 1,
    borderRadius: 8,
    padding: Spacing.two,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  moduleIcon: {
    width: 38,
    height: 38,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  moduleCopy: {
    flex: 1,
    gap: Spacing.half,
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  actionButton: {
    minHeight: 52,
    flex: 1,
    minWidth: 140,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: Spacing.three,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: Spacing.two,
  },
  resultBox: {
    borderWidth: 1,
    borderRadius: 8,
    padding: Spacing.three,
    maxHeight: 180,
  },
});
