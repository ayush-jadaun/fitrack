import { ReactNode } from 'react';
import { Platform, StyleSheet, View, ViewStyle } from 'react-native';
import { BlurView } from 'expo-blur';
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import { FullWindowOverlay } from 'react-native-screens';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { useColors } from './theme';

/** Height a floating GlassBar takes (bar + gap), for padding scroll content underneath it. */
export const GLASS_BAR_SPACE = 84;

/**
 * Frosted fill for any container: iOS 26 Liquid Glass, blur on older iOS, translucent on Android (blur there is costly).
 * Follows the app's light/dark setting, not the system's. Absolutely fills its parent; put it first inside a View with overflow hidden.
 */
export function Glass({ radius = 0 }: { radius?: number }) {
  const c = useColors();
  const light = c.bg === '#FFFFFF';
  const fill = [StyleSheet.absoluteFill, { borderRadius: radius }];
  if (Platform.OS !== 'ios') return <View style={[fill, { backgroundColor: c.surface + 'F2' }]} />;
  return isLiquidGlassAvailable()
    ? <GlassView style={fill} glassEffectStyle="regular" colorScheme={light ? 'light' : 'dark'} />
    : <BlurView style={fill} tint={light ? 'systemChromeMaterialLight' : 'systemChromeMaterialDark'} intensity={80} />;
}

/**
 * Bottom CTA dock (Blinkit/Swiggy-style): edge-to-edge, no card, no border. Content scrolls into a soft fade to the
 * screen background, and the solid primary button sits on top. Pad scroll content by GLASS_BAR_SPACE (Screen's
 * `footer` does both). `offset` lifts it, e.g. above an absolute tab bar.
 */
export function GlassBar({ children, style, offset = 0 }: { children: ReactNode; style?: ViewStyle; offset?: number }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, bottom: offset }}>
      <LinearGradient pointerEvents="none" colors={[c.bg + '00', c.bg + 'E6', c.bg]} locations={[0, 0.45, 1]} style={StyleSheet.absoluteFill} />
      <View style={[{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingTop: 20, paddingBottom: Math.max(insets.bottom, 12) }, style]}>
        {children}
      </View>
    </View>
  );
}

/** Sticky header band: solid screen background with a hairline, so content never shows muddy through it. */
export function GlassHeader({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  const c = useColors();
  return (
    <View style={[{ paddingHorizontal: 16, paddingVertical: 10, backgroundColor: c.bg, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: c.line }, style]}>
      {children}
    </View>
  );
}

/**
 * Full-screen layer above everything, native formSheets/modals included. On iOS a plain absolute View in the root
 * layout sits UNDER presented sheets, so this renders through FullWindowOverlay there. Mount it only while it shows
 * something (toast, dialog, confetti); touches outside its children pass through.
 */
export function TopLayer({ children }: { children: ReactNode }) {
  const layer = <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, { zIndex: 999 }]}>{children}</View>;
  return Platform.OS === 'ios' ? <FullWindowOverlay>{layer}</FullWindowOverlay> : layer;
}
