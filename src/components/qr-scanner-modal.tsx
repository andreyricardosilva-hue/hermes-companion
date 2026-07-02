import { CameraView, useCameraPermissions } from 'expo-camera';
import { SymbolView } from 'expo-symbols';
import React from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { useTheme } from '@/hooks/use-theme';
import { decodePairLink, type PairPayload } from '@/lib/pairing';

// Modal de pareamento por QR. Lê o código mostrado pelo instalador do Hermes
// (deep link hermes-agent://pair?...) e devolve o payload {baseUrl, key, ...}.
export function QRScannerModal({
  visible,
  onClose,
  onScanned,
}: {
  visible: boolean;
  onClose: () => void;
  onScanned: (payload: PairPayload) => void;
}) {
  const theme = useTheme();
  const [permission, requestPermission] = useCameraPermissions();
  const handled = React.useRef(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!visible) return;
    handled.current = false;
    setError(null);
    if (permission && !permission.granted && permission.canAskAgain) {
      requestPermission();
    }
  }, [visible]);

  function handleBarcode({ data }: { data: string }) {
    if (handled.current) return;
    const payload = decodePairLink(data);
    if (!payload) {
      setError('QR invalido. Aponte para o codigo mostrado pelo instalador do Hermes.');
      return;
    }
    handled.current = true;
    onScanned(payload);
  }

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.root}>
        {permission?.granted ? (
          <CameraView
            style={StyleSheet.absoluteFill}
            facing="back"
            barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
            onBarcodeScanned={handleBarcode}
          />
        ) : (
          <View style={[styles.permission, { backgroundColor: theme.background }]}>
            <SymbolView name="camera" size={48} tintColor={theme.textSecondary} />
            <ThemedText style={styles.permissionText} themeColor="textSecondary">
              Precisamos da camera para ler o QR de pareamento do seu Hermes.
            </ThemedText>
            <Pressable onPress={requestPermission} style={[styles.btn, { backgroundColor: theme.accent }]}>
              <ThemedText type="smallBold" style={{ color: theme.background }}>
                Permitir camera
              </ThemedText>
            </Pressable>
          </View>
        )}

        {/* Overlay: barra superior + mira + erro */}
        <SafeAreaView style={styles.overlay} pointerEvents="box-none">
          <View style={styles.topBar} pointerEvents="box-none">
            <Pressable onPress={onClose} style={styles.closeBtn} hitSlop={12}>
              <SymbolView name="xmark" size={22} tintColor="#FFFFFF" />
            </Pressable>
          </View>

          {permission?.granted && (
            <View style={styles.frameWrap} pointerEvents="none">
              <View style={[styles.frame, { borderColor: theme.accent }]} />
              <ThemedText style={styles.hint}>Aponte para o QR do instalador</ThemedText>
            </View>
          )}

          {!!error && (
            <View style={styles.errorBox} pointerEvents="none">
              <ThemedText type="small" style={styles.errorText}>
                {error}
              </ThemedText>
            </View>
          )}
        </SafeAreaView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#000',
  },
  permission: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
    gap: 16,
  },
  permissionText: {
    textAlign: 'center',
    maxWidth: 280,
    fontSize: 16,
    lineHeight: 24,
  },
  btn: {
    minHeight: 48,
    borderRadius: 8,
    paddingHorizontal: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  overlay: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'space-between',
  },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    padding: 16,
  },
  closeBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(0,0,0,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  frameWrap: {
    alignItems: 'center',
    gap: 16,
  },
  frame: {
    width: 240,
    height: 240,
    borderWidth: 3,
    borderRadius: 24,
    backgroundColor: 'transparent',
  },
  hint: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '600',
    textShadowColor: 'rgba(0,0,0,0.6)',
    textShadowRadius: 4,
  },
  errorBox: {
    margin: 24,
    padding: 12,
    borderRadius: 8,
    backgroundColor: 'rgba(180,40,40,0.9)',
  },
  errorText: {
    color: '#FFFFFF',
    textAlign: 'center',
  },
});
