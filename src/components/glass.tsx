import { ReactNode } from 'react';
import { Platform, StyleSheet, View, ViewStyle } from 'react-native';
import { BlurView } from 'expo-blur';
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useColors } from './theme';

/** Height a floating GlassBar takes (bar + gap), for padding scroll content underneath it. */
export const GLASS_BAR_SPACE = 84;

/**
 * Frosted fill for any container: iOS 26 Liquid Glass, blur on older iOS, translucent on Android (blur there is costly).
 * Absolutely fills its parent; put it first inside a View with overflow hidden.
 */
export function Glass({ radius = 0 }: { radius?: number }) {
  const c = useColors();
  const light = c.bg === '#FFFFFF';
  const fill = [StyleSheet.absoluteFill, { borderRadius: radius }];
  if (Platform.OS !== 'ios') return <View style={[fill, { backgroundColor: c.surface + 'F2' }]} />;
  return isLiquidGlassAvailable()
    ? <GlassView style={fill} glassEffectStyle="regular" />
    : <BlurView style={fill} tint={light ? 'systemChromeMaterialLight' : 'systemChromeMaterialDark'} intensity={80} />;
}

/**
 * Floating glass bar pinned above the bottom safe area: the home for a screen's primary CTA (Blinkit-style).
 * Mount it as a sibling AFTER the scroll content; pad that content by GLASS_BAR_SPACE (Screen's `footer` prop does both).
 * `offset` lifts it further, e.g. above an absolute tab bar.
 */
export function GlassBar({ children, style, offset = 0 }: { children: ReactNode; style?: ViewStyle; offset?: number }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  return (
    <Animated.View entering={FadeInDown.springify().damping(18)} pointerEvents="box-none"
      style={{ position: 'absolute', left: 12, right: 12, bottom: Math.max(insets.bottom, 12) + offset }}>
      <View style={[{
        flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderRadius: 24, overflow: 'hidden',
        borderWidth: StyleSheet.hairlineWidth, borderColor: c.border,
        shadowColor: '#000', shadowOpacity: 0.3, shadowRadius: 18, shadowOffset: { width: 0, height: 6 }, elevation: 10,
      }, style]}>
        <Glass radius={24} />
        {children}
      </View>
    </Animated.View>
  );
}

/** Frosted band for sticky headers (Screen's `sticky` prop pins it under the nav bar while content scrolls beneath). */
export function GlassHeader({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  const c = useColors();
  return (
    <View style={[{ paddingHorizontal: 16, paddingVertical: 10, overflow: 'hidden', borderBottomWidth: StyleSheet.hairlineWidth, borderColor: c.line }, style]}>
      <Glass />
      {children}
    </View>
  );
}
