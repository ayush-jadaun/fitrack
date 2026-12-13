import { useEffect, useState } from 'react';
import { AppState, Modal, Pressable, View } from 'react-native';
import * as Updates from 'expo-updates';
import { Ionicons } from '@expo/vector-icons';
import { useColors } from './theme';
import { haptic } from './motion';
import { T } from './ui';

/**
 * "Update ready" modal. expo-updates already downloads on launch (checkAutomatically ON_LOAD); this also checks when
 * the app comes back to the foreground, and once a new bundle is downloaded offers to restart into it right away.
 */
export function UpdatePrompt() {
  const c = useColors();
  const { isUpdatePending } = Updates.useUpdates();
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if (__DEV__ || !Updates.isEnabled) return;
    const check = async () => {
      try {
        const r = await Updates.checkForUpdateAsync();
        if (r.isAvailable) await Updates.fetchUpdateAsync();
      } catch { /* offline or server hiccup: try again next foreground */ }
    };
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') check(); });
    return () => sub.remove();
  }, []);

  const open = isUpdatePending && !dismissed;
  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={() => setDismissed(true)}>
      <View style={{ flex: 1, backgroundColor: '#0009', alignItems: 'center', justifyContent: 'center', padding: 28 }}>
        <View style={{ width: '100%', maxWidth: 360, backgroundColor: c.surface, borderRadius: 22, padding: 22, gap: 14, borderWidth: 1, borderColor: c.border }}>
          <View style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: c.accent + '22', alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="sparkles" size={24} color={c.accent} />
          </View>
          <T v="h2">Update ready</T>
          <T v="muted">A new version of Kaizen has downloaded. Refresh to start using it. Takes a second, nothing is lost.</T>
          <Pressable accessibilityRole="button" onPress={() => { haptic.success(); Updates.reloadAsync().catch(() => {}); }}
            style={({ pressed }) => ({ backgroundColor: c.accent, borderRadius: 14, paddingVertical: 14, alignItems: 'center', opacity: pressed ? 0.8 : 1 })}>
            <T style={{ color: c.accentText, fontWeight: '700', fontSize: 16 }}>Refresh now</T>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={() => setDismissed(true)} hitSlop={8} style={{ alignItems: 'center', paddingVertical: 6 }}>
            <T v="muted">Later</T>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}
