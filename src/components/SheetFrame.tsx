import { type ReactNode } from 'react';
import { Keyboard, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { Easing, runOnJS, SlideInDown, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { useColors } from './theme';
import { T } from './ui';

/** Routes shown as a ¾ bottom sheet (root Stack: presentation 'transparentModal' + screenLayout wraps them in SheetFrame). */
export const SHEET_ROUTES = new Set(['search', 'nutrition/add', 'nutrition/food', 'nutrition/recipe', 'nutrition/drink', 'nutrition/protein', 'nutrition/eggs']);

/**
 * Our own ¾-height sheet. Native formSheet detents kept jumping to full screen when a search field focused,
 * so the height here is fixed: 75% of the window. Tap the backdrop, the ×, or drag the grabber down to close.
 */
export function SheetFrame({ title, onClose: close, children }: { title?: string; onClose: () => void; children: ReactNode }) {
  const onClose = () => { Keyboard.dismiss(); close(); };
  const c = useColors();
  const { height } = useWindowDimensions();
  const y = useSharedValue(0);
  const drag = Gesture.Pan()
    .onUpdate((e) => { y.value = Math.max(0, e.translationY); })
    .onEnd((e) => {
      if (e.translationY > 120 || e.velocityY > 900) runOnJS(onClose)();
      else y.value = withTiming(0, { duration: 180, easing: Easing.out(Easing.cubic) });
    });
  const anim = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  return (
    <View style={StyleSheet.absoluteFill}>
      <Pressable accessibilityLabel="Close" style={[StyleSheet.absoluteFill, { backgroundColor: '#0008' }]} onPress={onClose} />
      <Animated.View entering={SlideInDown.duration(260).easing(Easing.out(Easing.cubic))}
        style={[{ position: 'absolute', left: 0, right: 0, bottom: 0, height: Math.round(height * 0.75), backgroundColor: c.bg,
          borderTopLeftRadius: 22, borderTopRightRadius: 22, overflow: 'hidden' }, anim]}>
        <GestureDetector gesture={drag}>
          <View style={{ paddingTop: 8, paddingBottom: 6, paddingHorizontal: 16 }}>
            <View style={{ alignSelf: 'center', width: 38, height: 5, borderRadius: 3, backgroundColor: c.border, marginBottom: 8 }} />
            <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 32 }}>
              <T v="h3" style={{ flex: 1 }} numberOfLines={1}>{title ?? ''}</T>
              <Pressable onPress={onClose} hitSlop={12} accessibilityRole="button" accessibilityLabel="Close"
                style={{ width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: c.surface2 }}>
                <Ionicons name="close" size={18} color={c.muted} />
              </Pressable>
            </View>
          </View>
        </GestureDetector>
        <View style={{ flex: 1 }} onStartShouldSetResponder={() => true} onResponderRelease={() => Keyboard.dismiss()}>{children}</View>
      </Animated.View>
    </View>
  );
}
