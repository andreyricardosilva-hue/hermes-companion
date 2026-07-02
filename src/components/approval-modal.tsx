import { SymbolView } from 'expo-symbols';
import { type ComponentProps } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import type { ApprovalChoice } from '@/hooks/use-hermes-client';
import { useTheme } from '@/hooks/use-theme';

type SymbolName = ComponentProps<typeof SymbolView>['name'];

export interface ApprovalRequest {
  command?: string;
  tool?: string;
  tool_name?: string;
  description?: string;
  choices?: string[];
  [k: string]: any;
}

const OPTIONS: { choice: ApprovalChoice; label: string; icon: SymbolName }[] = [
  { choice: 'once', label: 'Permitir uma vez', icon: 'checkmark.circle' },
  { choice: 'session', label: 'Permitir nesta sessao', icon: 'clock' },
  { choice: 'always', label: 'Permitir sempre', icon: 'infinity' },
  { choice: 'deny', label: 'Negar', icon: 'xmark.circle' },
];

// Modal de autorização estilo Claude: o agente pediu pra executar uma ação
// (approval.request via /v1/runs) e o usuário escolhe once/session/always/deny.
export function ApprovalModal({
  request,
  onChoose,
  onClose,
}: {
  request: ApprovalRequest | null;
  onChoose: (choice: ApprovalChoice) => void;
  onClose: () => void;
}) {
  const theme = useTheme();
  const visible = !!request;
  const command = request?.command || request?.description || '';
  const tool = request?.tool || request?.tool_name;
  const allowed =
    request?.choices && request.choices.length ? request.choices : ['once', 'session', 'always', 'deny'];
  const opts = OPTIONS.filter((o) => allowed.includes(o.choice));

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.overlay}>
        <ThemedView type="backgroundElement" style={[styles.card, { borderColor: theme.accent }]}>
          <View style={styles.header}>
            <View style={[styles.iconWrap, { backgroundColor: theme.accentSoft }]}>
              <SymbolView name="lock.shield" size={22} tintColor={theme.accent} />
            </View>
            <View style={{ flex: 1 }}>
              <ThemedText type="smallBold">Autorizacao necessaria</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                {tool ? `O agente quer usar: ${tool}` : 'O agente quer executar uma acao'}
              </ThemedText>
            </View>
          </View>

          {!!command && (
            <ScrollView style={[styles.cmdBox, { backgroundColor: theme.background, borderColor: theme.border }]}>
              <ThemedText type="code">{command}</ThemedText>
            </ScrollView>
          )}

          <View style={styles.actions}>
            {opts.map((o) => {
              const isDeny = o.choice === 'deny';
              const isPrimary = o.choice === 'once';
              const bg = isDeny
                ? theme.backgroundElement
                : isPrimary
                  ? theme.accent
                  : theme.accentSoft;
              const fg = isDeny ? theme.warning : isPrimary ? theme.background : theme.accent;
              return (
                <Pressable
                  key={o.choice}
                  onPress={() => onChoose(o.choice)}
                  style={({ pressed }) => [
                    styles.btn,
                    { backgroundColor: bg, borderColor: isDeny ? theme.border : theme.accent },
                    pressed && { opacity: 0.8 },
                  ]}>
                  <SymbolView name={o.icon} size={16} tintColor={fg} />
                  <ThemedText type="smallBold" style={{ color: fg }}>
                    {o.label}
                  </ThemedText>
                </Pressable>
              );
            })}
          </View>
        </ThemedView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.four,
  },
  card: {
    width: '100%',
    maxWidth: 420,
    borderWidth: 1,
    borderRadius: 16,
    padding: Spacing.four,
    gap: Spacing.three,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  iconWrap: {
    width: 40,
    height: 40,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cmdBox: {
    maxHeight: 160,
    borderWidth: 1,
    borderRadius: 10,
    padding: Spacing.three,
  },
  actions: {
    gap: Spacing.two,
  },
  btn: {
    minHeight: 48,
    borderWidth: 1,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.two,
  },
});
