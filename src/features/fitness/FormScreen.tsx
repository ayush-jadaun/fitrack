import { type ReactNode } from 'react';
import { ScrollView, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useColors, space } from '@/components/theme';

/**
 * `Screen` (same props, same look) for anything with text inputs: the scroll view moves the focused
 * field above the keyboard instead of leaving it underneath. Header and CTA scroll with the content.
 */
export function FormScreen({ children, footer, sticky }: { children: ReactNode; footer?: ReactNode; sticky?: ReactNode }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: insets.bottom + 48 }}
        automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive">
        <Animated.View entering={FadeIn.duration(180)} style={{ padding: space.lg, gap: space.lg }}>
          {sticky}
          {children}
          {footer ? <View style={{ gap: space.sm, marginTop: space.sm }}>{footer}</View> : null}
        </Animated.View>
      </ScrollView>
    </View>
  );
}
