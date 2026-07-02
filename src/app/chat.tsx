import { SymbolView } from 'expo-symbols';
import React from 'react';
import {
  ActivityIndicator,
  FlatList,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { ApprovalModal, type ApprovalRequest } from '@/components/approval-modal';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BottomTabInset, Spacing } from '@/constants/theme';
import { useHermesClient, type ApprovalChoice, type ChatStreamEvent } from '@/hooks/use-hermes-client';
import { useTheme } from '@/hooks/use-theme';

interface Session {
  id: string;
  title?: string | null;
  name?: string;
  preview?: string;
  created_at?: string;
}

function sessionLabel(s: Session): string {
  if (s.title && s.title.trim()) return s.title;
  if (s.name && s.name.trim()) return s.name;
  if (s.preview && s.preview.trim()) return s.preview.slice(0, 20);
  return 'Sessao';
}

interface Message {
  role: 'user' | 'assistant' | 'system';
  content: string;
  timestamp?: string;
}

// Extrai o texto incremental de um evento de streaming, tolerante a vários shapes
// (o payload exato depende da versão do Hermes; cobrimos as chaves mais comuns).
function deltaText(ev: ChatStreamEvent): string {
  const d = ev.data;
  if (typeof d === 'string') return d;
  if (d && typeof d === 'object') {
    return d.delta ?? d.content ?? d.text ?? d.token ?? d.message ?? '';
  }
  return '';
}

function toolName(ev: ChatStreamEvent): string {
  const d = ev.data;
  if (d && typeof d === 'object') return d.name ?? d.tool ?? d.tool_name ?? 'ferramenta';
  return 'ferramenta';
}

export default function ChatScreen() {
  const theme = useTheme();
  const hermes = useHermesClient();
  const insets = useSafeAreaInsets();

  const [sessions, setSessions] = React.useState<Session[]>([]);
  const [activeSession, setActiveSession] = React.useState<Session | null>(null);
  const [messages, setMessages] = React.useState<Message[]>([]);
  const [inputText, setInputText] = React.useState('');
  const [loading, setLoading] = React.useState(false);
  const [loadingSessions, setLoadingSessions] = React.useState(false);
  const [streamStatus, setStreamStatus] = React.useState('');
  const [approvalReq, setApprovalReq] = React.useState<ApprovalRequest | null>(null);
  const runIdRef = React.useRef<string | null>(null);
  const [kbShown, setKbShown] = React.useState(false);

  React.useEffect(() => {
    const show = Keyboard.addListener('keyboardWillShow', () => setKbShown(true));
    const hide = Keyboard.addListener('keyboardWillHide', () => setKbShown(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  React.useEffect(() => {
    if (hermes.connectionStatus === 'connected') {
      fetchSessions();
    }
  }, [hermes.connectionStatus, hermes.activeProfile]);

  React.useEffect(() => {
    if (activeSession) {
      fetchMessages(activeSession.id);
    } else {
      setMessages([]);
    }
  }, [activeSession]);

  async function fetchSessions() {
    setLoadingSessions(true);
    try {
      const data = await hermes.request('GET', '/api/sessions');
      // Hermes retorna {object:'list', data:[...]}.
      const list = Array.isArray(data) ? data : data.data || data.sessions || [];
      setSessions(list);
      if (list.length > 0 && !activeSession) {
        setActiveSession(list[0]);
      }
    } catch (e) {
      console.error('Error fetching sessions', e);
    } finally {
      setLoadingSessions(false);
    }
  }

  async function fetchMessages(sessionId: string) {
    try {
      const data = await hermes.request('GET', `/api/sessions/${sessionId}/messages`);
      const msgList = Array.isArray(data) ? data : data.data || data.messages || [];
      setMessages(msgList);
    } catch (e) {
      console.error('Error fetching messages', e);
    }
  }

  async function createSession() {
    try {
      const newSessionName = `Sessao ${sessions.length + 1}`;
      const resp = await hermes.request('POST', '/api/sessions', {}, { title: newSessionName });
      // Hermes retorna {object:'hermes.session', session:{id,...}}.
      const created: Session = resp.session || resp;
      if (!created.title) created.title = newSessionName;
      setSessions([created, ...sessions]);
      setActiveSession(created);
    } catch (e) {
      console.error('Error creating session', e);
    }
  }

  async function deleteSession(id: string) {
    try {
      await hermes.request('DELETE', `/api/sessions/${id}`);
      const updated = sessions.filter((s) => s.id !== id);
      setSessions(updated);
      if (activeSession?.id === id) {
        setActiveSession(updated[0] || null);
      }
    } catch (e) {
      console.error('Error deleting session', e);
    }
  }

  // Atualiza o conteúdo da última bolha do assistente (a que está sendo preenchida).
  function patchLastAssistant(text: string) {
    setMessages((prev) => {
      const copy = [...prev];
      for (let i = copy.length - 1; i >= 0; i--) {
        if (copy[i].role === 'assistant') {
          copy[i] = { ...copy[i], content: text };
          return copy;
        }
      }
      return copy;
    });
  }

  async function sendMessage() {
    if (!inputText.trim() || !activeSession || loading) return;

    const content = inputText.trim();
    const userMessage: Message = { role: 'user', content };
    // Otimista: adiciona a msg do usuário + uma bolha vazia do assistente pra preencher.
    setMessages((prev) => [...prev, userMessage, { role: 'assistant', content: '' }]);
    setInputText('');
    setLoading(true);
    setStreamStatus('Pensando…');

    let assistantText = '';

    // Chat avançado via /v1/runs: traz tool progress + approval (estilo Claude).
    await hermes.runChat(activeSession.id, content, {
      onRun: (rid) => {
        runIdRef.current = rid;
      },
      onEvent: (ev: ChatStreamEvent) => {
        switch (ev.type) {
          case 'message.delta':
          case 'assistant.delta':
          case 'thinking.delta':
          case 'message': {
            const t = deltaText(ev);
            if (t) {
              assistantText += t;
              patchLastAssistant(assistantText);
              setStreamStatus('');
            }
            break;
          }
          case 'assistant.completed':
          case 'message.completed':
          case 'message.complete': {
            const c = ev.data?.content;
            if (typeof c === 'string' && c.length) {
              assistantText = c;
              patchLastAssistant(assistantText);
            }
            setStreamStatus('');
            break;
          }
          case 'tool.started':
          case 'tool.start':
            setStreamStatus(`Usando ${toolName(ev)}…`);
            break;
          case 'tool.completed':
          case 'tool.complete':
          case 'tool.failed':
            setStreamStatus('');
            break;
          case 'approval.request':
            // O agente pediu autorização → abre o modal estilo Claude.
            setStreamStatus('Aguardando sua autorizacao…');
            setApprovalReq(ev.data as ApprovalRequest);
            break;
          case 'run.failed': {
            const err = ev.data?.error;
            if (typeof err === 'string' && err.length) {
              assistantText = assistantText || `⚠️ ${err}`;
              patchLastAssistant(assistantText);
            }
            setStreamStatus('');
            break;
          }
          case 'error':
            setStreamStatus('');
            break;
          default:
            break;
        }
      },
      onDone: () => {
        setLoading(false);
        setStreamStatus('');
        runIdRef.current = null;
        if (!assistantText && activeSession) {
          fetchMessages(activeSession.id);
        }
      },
      onError: (e: Error) => {
        setLoading(false);
        setStreamStatus('');
        runIdRef.current = null;
        setMessages((prev) => {
          const trimmed =
            prev.length && prev[prev.length - 1].role === 'assistant' && !prev[prev.length - 1].content
              ? prev.slice(0, -1)
              : prev;
          return [
            ...trimmed,
            { role: 'system', content: `Falha ao obter resposta: ${e.message}. Verifique a conexao.` },
          ];
        });
      },
    });
  }

  function handleApproval(choice: ApprovalChoice) {
    const rid = runIdRef.current;
    setApprovalReq(null);
    if (!rid) return;
    setStreamStatus(choice === 'deny' ? 'Negado…' : 'Autorizado…');
    hermes.respondApproval(rid, choice).catch((e: Error) => {
      setMessages((prev) => [
        ...prev,
        { role: 'system', content: `Falha ao responder autorizacao: ${e.message}` },
      ]);
    });
  }

  function handleStop() {
    const rid = runIdRef.current;
    if (rid) hermes.stopRun(rid).catch(() => {});
    setLoading(false);
    setStreamStatus('');
  }

  if (hermes.connectionStatus !== 'connected') {
    return (
      <ThemedView style={styles.centerContainer}>
        <SymbolView name="bolt.horizontal.circle" size={48} tintColor={theme.textSecondary} />
        <ThemedText style={styles.centerText} themeColor="textSecondary">
          Conecte-se a uma instancia Hermes no Painel para iniciar o chat.
        </ThemedText>
      </ThemedView>
    );
  }

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.safeArea} edges={['top']}>
        {/* Session Selector / Sidebar */}
        <View style={[styles.sessionList, { borderBottomColor: theme.border }]}>
          <FlatList
            horizontal
            showsHorizontalScrollIndicator={false}
            data={sessions}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.sessionScroll}
            renderItem={({ item }) => {
              const active = item.id === activeSession?.id;
              return (
                <Pressable
                  onPress={() => setActiveSession(item)}
                  style={[
                    styles.sessionTab,
                    active && { backgroundColor: theme.accentSoft, borderColor: theme.accent },
                    { borderColor: theme.border },
                  ]}>
                  <ThemedText type="smallBold" themeColor={active ? 'accent' : 'textSecondary'}>
                    {sessionLabel(item)}
                  </ThemedText>
                  {active && (
                    <Pressable onPress={() => deleteSession(item.id)} style={styles.deleteBtn}>
                      <SymbolView name="xmark.circle.fill" size={14} tintColor={theme.accent} />
                    </Pressable>
                  )}
                </Pressable>
              );
            }}
          />
          <Pressable onPress={createSession} style={[styles.addBtn, { backgroundColor: theme.accent }]}>
            <SymbolView name="plus" size={18} tintColor={theme.background} />
          </Pressable>
        </View>

        {/* Chat Area */}
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.chatArea}
          keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0}>
          {loadingSessions ? (
            <View style={styles.center}>
              <ActivityIndicator color={theme.accent} size="large" />
            </View>
          ) : activeSession ? (
            <FlatList
              data={messages}
              keyExtractor={(_, index) => index.toString()}
              contentContainerStyle={styles.messagesList}
              renderItem={({ item }) => {
                const isUser = item.role === 'user';
                const isSystem = item.role === 'system';

                if (isSystem) {
                  return (
                    <View style={styles.systemMessage}>
                      <ThemedText type="small" style={{ color: theme.warning }}>
                        {item.content}
                      </ThemedText>
                    </View>
                  );
                }

                return (
                  <View style={[styles.bubbleRow, isUser ? styles.userRow : styles.assistantRow]}>
                    <ThemedView
                      type={isUser ? 'accentSoft' : 'backgroundElement'}
                      style={[
                        styles.bubble,
                        isUser
                          ? [styles.userBubble, { borderColor: theme.accent }]
                          : [styles.assistantBubble, { borderColor: theme.border }],
                      ]}>
                      <ThemedText style={styles.bubbleText}>
                        {item.content || (isUser ? '' : '…')}
                      </ThemedText>
                    </ThemedView>
                  </View>
                );
              }}
            />
          ) : (
            <View style={styles.center}>
              <ThemedText themeColor="textSecondary">Crie uma sessao para comecar</ThemedText>
            </View>
          )}

          {/* Indicador de streaming (pensando / ferramenta em uso) */}
          {!!streamStatus && (
            <View style={styles.streamStatusRow}>
              <ActivityIndicator size="small" color={theme.accent} />
              <ThemedText type="small" themeColor="textSecondary">
                {streamStatus}
              </ThemedText>
            </View>
          )}

          {/* Chat Input */}
          {activeSession && (
            <View
              style={[
                styles.inputRow,
                { borderTopColor: theme.border, paddingBottom: kbShown ? Spacing.two : insets.bottom + BottomTabInset + Spacing.two },
              ]}>
              <TextInput
                value={inputText}
                onChangeText={setInputText}
                placeholder="Pergunte algo ao Hermes..."
                placeholderTextColor={theme.textSecondary}
                style={[
                  styles.input,
                  {
                    color: theme.text,
                    backgroundColor: theme.backgroundElement,
                    borderColor: theme.border,
                  },
                ]}
              />
              {loading ? (
                <Pressable onPress={handleStop} style={[styles.sendBtn, { backgroundColor: theme.warning }]}>
                  <SymbolView name="stop.fill" size={18} tintColor={theme.background} />
                </Pressable>
              ) : (
                <Pressable
                  onPress={sendMessage}
                  disabled={!inputText.trim()}
                  style={[styles.sendBtn, { backgroundColor: inputText.trim() ? theme.accent : theme.border }]}>
                  <SymbolView name="paperplane.fill" size={18} tintColor={theme.background} />
                </Pressable>
              )}
            </View>
          )}
        </KeyboardAvoidingView>
      </SafeAreaView>
      <ApprovalModal
        request={approvalReq}
        onChoose={handleApproval}
        onClose={() => handleApproval('deny')}
      />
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
  sessionList: {
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: 1,
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.three,
    gap: Spacing.two,
  },
  sessionScroll: {
    gap: Spacing.two,
    paddingRight: Spacing.five,
  },
  sessionTab: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 20,
    paddingHorizontal: Spacing.three,
    paddingVertical: 6,
    gap: Spacing.one,
  },
  deleteBtn: {
    marginLeft: Spacing.one,
  },
  addBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chatArea: {
    flex: 1,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  messagesList: {
    padding: Spacing.three,
    gap: Spacing.two,
  },
  bubbleRow: {
    flexDirection: 'row',
    width: '100%',
    marginVertical: Spacing.one,
  },
  userRow: {
    justifyContent: 'flex-end',
  },
  assistantRow: {
    justifyContent: 'flex-start',
  },
  bubble: {
    maxWidth: '80%',
    padding: Spacing.three,
    borderRadius: 16,
    borderWidth: 1,
  },
  userBubble: {
    borderBottomRightRadius: 2,
  },
  assistantBubble: {
    borderBottomLeftRadius: 2,
  },
  bubbleText: {
    fontSize: 15,
    lineHeight: 22,
  },
  systemMessage: {
    alignSelf: 'center',
    marginVertical: Spacing.two,
    paddingHorizontal: Spacing.three,
    paddingVertical: 4,
    backgroundColor: '#3A2A13',
    borderRadius: 8,
  },
  streamStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.one,
  },
  inputRow: {
    flexDirection: 'row',
    padding: Spacing.three,
    borderTopWidth: 1,
    gap: Spacing.two,
    alignItems: 'center',
  },
  input: {
    flex: 1,
    minHeight: 48,
    borderRadius: 24,
    borderWidth: 1,
    paddingHorizontal: Spacing.four,
    fontSize: 15,
  },
  sendBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
