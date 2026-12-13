import { useEffect, useState } from 'react';
import { AccessibilityInfo, Pressable, Text, View } from 'react-native';
import Animated, { FadeInDown, FadeOutDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useColors } from './theme';
import { haptic } from './motion';
import { TopLayer } from './glass';

type Toast = { id: number; msg: string; onUndo?: () => void | Promise<void> };
let push: ((t: Toast) => void) | null = null;
let seq = 0;

/**
 * Lowest free spot above the focused screen's bottom chrome (tab bar, GlassBar footer, keyboard), in px from the
 * window bottom. Screen sets it while focused so the toast never covers the footer CTA; null = default height.
 */
let floor: { owner: object; px: number } | null = null;
export function setToastFloor(owner: object, px: number | null) {
  if (px != null) floor = { owner, px };
  else if (floor?.owner === owner) floor = null;
}

/** Show "Deleted · Undo" at the bottom for 5 s. Do the action first; `onUndo` reverses it. */
export function toast(msg: string, onUndo?: Toast['onUndo']) {
  push?.({ id: ++seq, msg, onUndo });
  AccessibilityInfo.announceForAccessibility(onUndo ? `${msg}. Undo available.` : msg);
}

/** Mounted once in app/_layout.tsx. Renders in a TopLayer so it also shows over formSheets. */
export function ToastHost() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const [t, setT] = useState<Toast | null>(null);
  useEffect(() => { push = setT; return () => { push = null; }; }, []);
  useEffect(() => {
    if (!t) return;
    const h = setTimeout(() => setT((cur) => (cur?.id === t.id ? null : cur)), 5000);
    return () => clearTimeout(h);
  }, [t]);
  if (!t) return null;
  return (
    <TopLayer>
      <Animated.View key={t.id} entering={FadeInDown.duration(180)} exiting={FadeOutDown.duration(150)} pointerEvents="box-none"
        style={{ position: 'absolute', left: 12, right: 12, bottom: floor?.px ?? insets.bottom + 64 }}>
        <View accessibilityRole="alert" accessibilityLiveRegion="polite" style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: c.surface2, borderRadius: 14,
          borderWidth: 1, borderColor: c.border, paddingLeft: 16, paddingVertical: 4, minHeight: 52, shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 12, elevation: 8 }}>
          <Text style={{ color: c.text, flex: 1, fontSize: 15, paddingVertical: 10 }} numberOfLines={2}>{t.msg}</Text>
          {t.onUndo && (
            <Pressable hitSlop={8} accessibilityRole="button" accessibilityLabel="Undo" onPress={async () => { setT(null); haptic.tap(); await t.onUndo!(); }}
              style={({ pressed }) => ({ paddingHorizontal: 16, paddingVertical: 12, opacity: pressed ? 0.5 : 1 })}>
              <Text style={{ color: c.accent, fontWeight: '700', fontSize: 15 }}>Undo</Text>
            </Pressable>
          )}
        </View>
      </Animated.View>
    </TopLayer>
  );
}
