import { SymbolView } from 'expo-symbols';
import React from 'react';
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
import { useHermesClient } from '@/hooks/use-hermes-client';
import { useTheme } from '@/hooks/use-theme';

// Tela de tarefas agendadas via /api/jobs (CRUD real, ver gateway/platforms/api_server.py
// no repo do Hermes Agent). O "schedule" aceita texto livre: "30m", "every 2h", ou
// cron clássico "0 9 * * *" — o próprio Hermes interpreta, não fazemos parsing aqui.
interface Job {
  id: string;
  name: string;
  schedule?: string;
  schedule_display?: string;
  prompt?: string;
  enabled?: boolean;
  state?: string;
  next_run_at?: string | number | null;
  deliver?: string;
}

function scheduleLabel(j: Job): string {
  return j.schedule_display || j.schedule || '—';
}

function isPaused(j: Job): boolean {
  if (j.state) return j.state === 'paused';
  return j.enabled === false;
}

function nextRunLabel(j: Job): string | null {
  if (!j.next_run_at) return null;
  const ts = typeof j.next_run_at === 'number' ? j.next_run_at * 1000 : Date.parse(j.next_run_at);
  if (Number.isNaN(ts)) return null;
  try {
    return new Date(ts).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  } catch {
    return null;
  }
}

export default function JobsScreen() {
  const theme = useTheme();
  const hermes = useHermesClient();

  const [jobs, setJobs] = React.useState<Job[]>([]);
  const [loading, setLoading] = React.useState(false);
  const [showForm, setShowForm] = React.useState(false);
  const [name, setName] = React.useState('');
  const [schedule, setSchedule] = React.useState('');
  const [prompt, setPrompt] = React.useState('');
  const [saving, setSaving] = React.useState(false);
  const [busyId, setBusyId] = React.useState<string | null>(null);

  const connected = hermes.connectionStatus === 'connected';

  React.useEffect(() => {
    if (connected) loadJobs();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connected, hermes.activeProfile]);

  async function loadJobs() {
    setLoading(true);
    try {
      const data = await hermes.request('GET', '/api/jobs');
      setJobs(Array.isArray(data?.jobs) ? data.jobs : []);
    } catch (e) {
      console.error('Error loading jobs', e);
    } finally {
      setLoading(false);
    }
  }

  async function createJob() {
    if (!name.trim() || !schedule.trim()) {
      Alert.alert('Erro', 'Nome e agendamento são obrigatórios.');
      return;
    }
    setSaving(true);
    try {
      await hermes.request('POST', '/api/jobs', {}, {
        name: name.trim(),
        schedule: schedule.trim(),
        prompt: prompt.trim(),
      });
      setName('');
      setSchedule('');
      setPrompt('');
      setShowForm(false);
      await loadJobs();
    } catch (e: any) {
      Alert.alert('Erro ao criar', e?.message || 'Falha ao criar a tarefa.');
    } finally {
      setSaving(false);
    }
  }

  async function toggleJob(job: Job) {
    setBusyId(job.id);
    try {
      await hermes.request('POST', `/api/jobs/${job.id}/${isPaused(job) ? 'resume' : 'pause'}`, {}, {});
      await loadJobs();
    } catch (e: any) {
      Alert.alert('Erro', e?.message || 'Falha ao atualizar a tarefa.');
    } finally {
      setBusyId(null);
    }
  }

  async function runNow(job: Job) {
    setBusyId(job.id);
    try {
      await hermes.request('POST', `/api/jobs/${job.id}/run`, {}, {});
      Alert.alert('Disparado', 'A tarefa vai rodar no próximo tick do agendador.');
    } catch (e: any) {
      Alert.alert('Erro', e?.message || 'Falha ao rodar a tarefa agora.');
    } finally {
      setBusyId(null);
    }
  }

  function confirmDelete(job: Job) {
    Alert.alert('Remover tarefa', `Remover "${job.name}"? Essa ação não pode ser desfeita.`, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Remover',
        style: 'destructive',
        onPress: async () => {
          setBusyId(job.id);
          try {
            await hermes.request('DELETE', `/api/jobs/${job.id}`);
            await loadJobs();
          } catch (e: any) {
            Alert.alert('Erro', e?.message || 'Falha ao remover.');
          } finally {
            setBusyId(null);
          }
        },
      },
    ]);
  }

  if (!connected) {
    return (
      <ThemedView style={styles.centerContainer}>
        <SymbolView name="clock" size={48} tintColor={theme.textSecondary} />
        <ThemedText style={styles.centerText} themeColor="textSecondary">
          Conecte-se a uma instancia Hermes para gerenciar tarefas agendadas.
        </ThemedText>
      </ThemedView>
    );
  }

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <View style={styles.headerRow}>
            <ThemedText type="title" style={styles.title}>Tarefas agendadas</ThemedText>
            <Pressable
              onPress={() => setShowForm((v) => !v)}
              style={[styles.addBtn, { backgroundColor: theme.accent }]}>
              <SymbolView name={showForm ? 'xmark' : 'plus'} size={18} tintColor={theme.background} />
            </Pressable>
          </View>
          <ThemedText themeColor="textSecondary" style={styles.description}>
            Briefings diários, backups noturnos, auditorias semanais — em linguagem natural.
          </ThemedText>

          {showForm && (
            <ThemedView type="backgroundElement" style={[styles.panel, { borderColor: theme.border }]}>
              <Field label="Nome" value={name} onChangeText={setName} placeholder="Ex: Resumo da caixa de entrada" />
              <Field
                label="Agendamento"
                value={schedule}
                onChangeText={setSchedule}
                placeholder="30m · every 2h · 0 9 * * *"
              />
              <Field
                label="O que o agente deve fazer"
                value={prompt}
                onChangeText={setPrompt}
                placeholder="Resuma os e-mails não lidos e me avise"
                multiline
              />
              <Pressable
                onPress={createJob}
                disabled={saving}
                style={({ pressed }) => [
                  styles.saveBtn,
                  { backgroundColor: theme.accent },
                  pressed && { opacity: 0.8 },
                ]}>
                {saving ? (
                  <ActivityIndicator color={theme.background} />
                ) : (
                  <ThemedText type="smallBold" style={{ color: theme.background }}>
                    Criar tarefa
                  </ThemedText>
                )}
              </Pressable>
            </ThemedView>
          )}

          {loading ? (
            <View style={styles.center}>
              <ActivityIndicator color={theme.accent} />
            </View>
          ) : jobs.length === 0 ? (
            <ThemedView type="backgroundElement" style={[styles.panel, { borderColor: theme.border, alignItems: 'center' }]}>
              <ThemedText themeColor="textSecondary">Nenhuma tarefa agendada ainda.</ThemedText>
            </ThemedView>
          ) : (
            jobs.map((job) => {
              const paused = isPaused(job);
              const nextRun = nextRunLabel(job);
              const busy = busyId === job.id;
              return (
                <ThemedView key={job.id} type="backgroundElement" style={[styles.panel, { borderColor: theme.border }]}>
                  <View style={styles.jobHeader}>
                    <View style={{ flex: 1 }}>
                      <ThemedText type="smallBold">{job.name}</ThemedText>
                      <ThemedText type="small" themeColor="textSecondary">
                        {scheduleLabel(job)}{nextRun ? ` · próxima: ${nextRun}` : ''}
                      </ThemedText>
                    </View>
                    <View style={[styles.badge, { borderColor: paused ? theme.warning : theme.success }]}>
                      <ThemedText type="small" style={{ color: paused ? theme.warning : theme.success }}>
                        {paused ? 'Pausada' : 'Ativa'}
                      </ThemedText>
                    </View>
                  </View>
                  {!!job.prompt && (
                    <ThemedText type="small" themeColor="textSecondary" numberOfLines={2}>
                      {job.prompt}
                    </ThemedText>
                  )}
                  <View style={styles.jobActions}>
                    <Pressable
                      onPress={() => toggleJob(job)}
                      disabled={busy}
                      style={[styles.jobBtn, { borderColor: theme.border }]}>
                      <SymbolView name={paused ? 'play.fill' : 'pause.fill'} size={14} tintColor={theme.text} />
                      <ThemedText type="small">{paused ? 'Retomar' : 'Pausar'}</ThemedText>
                    </Pressable>
                    <Pressable
                      onPress={() => runNow(job)}
                      disabled={busy}
                      style={[styles.jobBtn, { borderColor: theme.border }]}>
                      <SymbolView name="bolt.fill" size={14} tintColor={theme.text} />
                      <ThemedText type="small">Rodar agora</ThemedText>
                    </Pressable>
                    <Pressable
                      onPress={() => confirmDelete(job)}
                      disabled={busy}
                      style={[styles.jobBtn, { borderColor: theme.border }]}>
                      <SymbolView name="trash" size={14} tintColor={theme.warning} />
                      <ThemedText type="small" style={{ color: theme.warning }}>Remover</ThemedText>
                    </Pressable>
                  </View>
                </ThemedView>
              );
            })
          )}
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}

function Field({
  label,
  value,
  onChangeText,
  placeholder,
  multiline,
}: {
  label: string;
  value: string;
  onChangeText: (v: string) => void;
  placeholder?: string;
  multiline?: boolean;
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
        multiline={multiline}
        style={[
          styles.input,
          multiline && styles.inputMultiline,
          { color: theme.text, borderColor: theme.border, backgroundColor: theme.background },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  safeArea: { flex: 1 },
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
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.three,
    paddingBottom: BottomTabInset + Spacing.five,
    gap: Spacing.three,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: { fontSize: 30, lineHeight: 36 },
  addBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  description: { fontSize: 15, lineHeight: 22, marginTop: -Spacing.two },
  panel: {
    borderWidth: 1,
    borderRadius: 8,
    padding: Spacing.three,
    gap: Spacing.two,
  },
  fieldGroup: { gap: Spacing.one },
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: Spacing.three,
    fontSize: 15,
  },
  inputMultiline: {
    minHeight: 80,
    paddingTop: Spacing.two,
    textAlignVertical: 'top',
  },
  saveBtn: {
    minHeight: 48,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: Spacing.one,
  },
  center: { paddingVertical: Spacing.five, alignItems: 'center' },
  jobHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.two,
  },
  badge: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: Spacing.two,
    paddingVertical: 2,
  },
  jobActions: {
    flexDirection: 'row',
    gap: Spacing.two,
    flexWrap: 'wrap',
  },
  jobBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.one,
  },
});
