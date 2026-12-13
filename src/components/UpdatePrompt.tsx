import { useEffect, useState } from 'react';
import { AppState, Pressable, View } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import * as Updates from 'expo-updates';
import { Ionicons } from '@expo/vector-icons';
import { useColors } from './theme';
import { haptic } from './motion';
import { TopLayer } from './glass';
import { T } from './ui';

/** Check the server and download a new bundle if there is one. Returns true when an update is ready to apply. */
export async function checkForUpdate(): Promise<boolean> {
  if (__DEV__ || !Updates.isEnabled) return false;
  try {
    const r = await Updates.checkForUpdateAsync();
    if (!r.isAvailable) return false;
    await Updates.fetchUpdateAsync();
    return true;
  } catch { return false; } // offline or server hiccup: try again next time
}

/**
 * "Update ready" card. Checks on launch and every time the app comes to the foreground; once a new bundle is
 * downloaded it offers a one-tap restart into it. Drawn in TopLayer (not RN Modal), so it also shows over sheets.
 */
export function UpdatePrompt() {
  const c = useColors();
  const { isUpdatePending } = Updates.useUpdates();
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    checkForUpdate();
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') checkForUpdate(); });
    return () => sub.remove();
  }, []);

  if (!isUpdatePending || dismissed) return null;
  return (
    <TopLayer>
      <Animated.View entering={FadeIn.duration(180)} exiting={FadeOut.duration(150)}
        style={{ flex: 1, backgroundColor: '#0009', alignItems: 'center', justifyContent: 'center', padding: 28 }}>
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
      </Animated.View>
    </TopLayer>
  );
}
