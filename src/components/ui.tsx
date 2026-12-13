import { ComponentRef, ReactNode, RefObject, useContext, useEffect, useRef, useState } from 'react';
import {
  Keyboard, Platform, Pressable, PressableProps, ScrollView, ScrollViewProps, StyleSheet, Text, TextInputProps, TextStyle, View, ViewStyle,
} from 'react-native';
import Animated, { Easing, FadeIn, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { NavigationContext } from 'expo-router/react-navigation';
import { BottomTabBarHeightContext } from 'expo-router/tabs';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { haptic } from './motion';
import { SkeletonCard } from './nm/skeleton';
import { Button as NmButton } from './nm/button';
import { Input as NmInput } from './nm/input';
import { Alert } from './Dialog';
import { setToastFloor } from './undo';
import { useColors, space } from './theme';

export type IconName = keyof typeof Ionicons.glyphMap;
export const Icon = ({ name, size = 20, color }: { name: IconName; size?: number; color?: string }) => {
  const c = useColors();
  return <Ionicons name={name} size={size} color={color ?? c.text} />;
};

export { Glass, GlassBar, GlassHeader, GLASS_BAR_SPACE } from './glass';

const SPRING = { damping: 15, stiffness: 320, mass: 0.6 };
const APressable = Animated.createAnimatedComponent(Pressable);

/**
 * Bouncy pressable: springs to `scaleTo` while held and gives a light haptic when the press lands
 * (on the confirmed press, not press-in, so starting a scroll on top of it never buzzes). Press-in waits a beat
 * so a scroll that starts on it doesn't flicker the scale; long-press gets a firmer tap. No scale under Reduce Motion.
 */
export function Press({ onPress, onLongPress, scaleTo = 0.97, haptics = true, style, children, ...rest }: Omit<PressableProps, 'style' | 'children'> & {
  scaleTo?: number; haptics?: boolean; style?: ViewStyle | ViewStyle[]; children?: ReactNode;
}) {
  const s = useSharedValue(1);
  const still = useReducedMotion();
  const anim = useAnimatedStyle(() => ({ transform: [{ scale: s.value }] }));
  return (
    <APressable
      accessibilityRole={onPress || onLongPress ? 'button' : undefined}
      unstable_pressDelay={60}
      {...rest}
      onPressIn={(e) => { if (!still) s.set(withSpring(scaleTo, SPRING)); rest.onPressIn?.(e); }}
      onPressOut={(e) => { s.set(withSpring(1, SPRING)); rest.onPressOut?.(e); }}
      onPress={onPress ? (e) => { if (haptics) haptic.tap(); onPress(e); } : undefined}
      onLongPress={onLongPress ? (e) => { if (haptics) haptic.heavy(); onLongPress(e); } : undefined}
      style={[style, anim]}
    >
      {children}
    </APressable>
  );
}

/** How much of `ref`'s view the keyboard covers (0 when hidden). Works in sheets and with Android's adjustResize. */
function useKeyboardOverlap(ref: RefObject<ComponentRef<typeof View> | null>, enabled: boolean) {
  const [kb, setKb] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    const ios = Platform.OS === 'ios';
    const show = Keyboard.addListener(ios ? 'keyboardWillShow' : 'keyboardDidShow', (e) => {
      ref.current?.measureInWindow((_x, y, _w, h) => setKb(Math.max(0, Math.round(y + h - e.endCoordinates.screenY))));
    });
    const hide = Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', () => setKb(0));
    return () => { show.remove(); hide.remove(); };
  }, [ref, enabled]);
  return kb;
}

/**
 * Page scaffold. `sticky` pins a frosted GlassHeader at the top while content scrolls under it;
 * `footer` floats a GlassBar (primary CTA) and pads the content so nothing hides behind it.
 * Bottom chrome is handled here: inside the tab navigator content clears the absolute tab bar and the bar floats
 * above it; with the keyboard up the bar rides on top of the keyboard and the scroll view insets itself (iOS).
 * In a formSheet the bar sits at the sheet's bottom edge. While focused it tells the undo toast where to sit.
 */
export function Screen({ children, scroll = true, style, sticky, footer, onScroll }: {
  children: ReactNode; scroll?: boolean; style?: ViewStyle; sticky?: ReactNode; footer?: ReactNode;
  onScroll?: ScrollViewProps['onScroll'];
}) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const tabBar = useContext(BottomTabBarHeightContext); // undefined outside the tab navigator
  const nav = useContext(NavigationContext);
  const root = useRef<ComponentRef<typeof View>>(null);
  const kb = useKeyboardOverlap(root, !!footer);
  const base = Math.max(insets.bottom, 12);
  const pad = (tabBar || insets.bottom) + 48;
  const toastAt = kb ? kb + 8 : tabBar ? tabBar + 8 : base + 8;

  const [owner] = useState(() => ({}));
  useEffect(() => {
    if (!nav) return;
    const on = () => setToastFloor(owner, toastAt);
    if (nav.isFocused()) on();
    const a = nav.addListener('focus', on);
    const b = nav.addListener('blur', () => setToastFloor(owner, null));
    return () => { a(); b(); setToastFloor(owner, null); };
  }, [nav, owner, toastAt]);

  // Owner prefers the pre-glass layout: header scrolls with content, primary CTA sits at the end of the content.
  const inner = (
    <Animated.View entering={FadeIn.duration(180)} style={[{ padding: space.lg, gap: space.lg }, style]}>
      {sticky}
      {children}
      {footer ? <View style={{ gap: space.sm, marginTop: space.sm }}>{footer}</View> : null}
    </Animated.View>
  );
  // A JS responder on the root ate the first drag of the ScrollView (the screen "froze" for a moment). The ScrollView's
  // keyboardShouldPersistTaps="handled" already hides the keyboard on taps outside inputs; only non-scroll screens need it.
  return (
    <View ref={root} style={{ flex: 1, backgroundColor: c.bg }} {...(scroll ? {} : { onStartShouldSetResponder: () => true, onResponderRelease: () => Keyboard.dismiss() })}>
      {scroll ? (
        <ScrollView style={{ flex: 1 }} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: pad }}
          automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'} keyboardDismissMode="interactive"
          onScroll={onScroll} scrollEventThrottle={onScroll ? 16 : undefined}>
          {inner}
        </ScrollView>
      ) : inner}
    </View>
  );
}

type V = 'h1' | 'h2' | 'h3' | 'body' | 'muted' | 'small' | 'big' | 'huge';
const sizes: Record<V, TextStyle> = {
  huge: { fontSize: 64, fontWeight: '800', fontVariant: ['tabular-nums'], letterSpacing: -1 },
  big: { fontSize: 32, fontWeight: '800', fontVariant: ['tabular-nums'] },
  h1: { fontSize: 26, fontWeight: '800' },
  h2: { fontSize: 19, fontWeight: '700' },
  h3: { fontSize: 15, fontWeight: '700' },
  body: { fontSize: 15 },
  muted: { fontSize: 14 },
  small: { fontSize: 12, letterSpacing: 0.4 },
};

export function T({ v = 'body', color, style, children, numberOfLines, onPress }: {
  v?: V; color?: string; style?: TextStyle | TextStyle[]; children: ReactNode; numberOfLines?: number; onPress?: () => void;
}) {
  const c = useColors();
  const col = color ?? (v === 'muted' || v === 'small' ? c.muted : c.text);
  return (
    <Text numberOfLines={numberOfLines} onPress={onPress} accessibilityRole={onPress ? 'link' : undefined}
      suppressHighlighting style={[sizes[v], { color: col }, style as TextStyle]}>{children}</Text>
  );
}

/** FitOS button API, rendered by native-mate Button (press animation, haptics, theming). */
export function Btn({ title, onPress, kind = 'primary', disabled, style, small, icon }: {
  title: string; icon?: IconName; onPress: () => void; kind?: 'primary' | 'secondary' | 'danger' | 'ghost'; disabled?: boolean; style?: ViewStyle; small?: boolean;
}) {
  const c = useColors();
  // secondary -> outline: native-mate's secondary fill equals our card surface and would vanish inside cards
  const variant = ({ primary: 'default', secondary: 'outline', danger: 'destructive', ghost: 'ghost' } as const)[kind];
  const fg = { primary: c.accentText, secondary: c.text, danger: '#fff', ghost: c.accent }[kind];
  return (
    <NmButton variant={variant} size={small ? 'sm' : 'lg'} disabled={disabled} onPress={() => { Keyboard.dismiss(); onPress(); }} style={style}
      color={kind === 'ghost' ? c.accent : undefined}
      iconLeft={icon ? <Ionicons name={icon} size={small ? 16 : 18} color={fg} /> : undefined}
      accessibilityLabel={title || undefined}>
      {title || undefined}
    </NmButton>
  );
}

/** FitOS input API, rendered by native-mate Input (focus ring, clear, theming). Shares a Row evenly. */
export function Input(props: TextInputProps & { label?: string; suffixText?: string }) {
  const { label, style, ...rest } = props;
  return (
    <View style={[{ flexGrow: 1, flexBasis: 0 }, style as ViewStyle]}>
      <NmInput label={label} returnKeyType={rest.multiline ? undefined : 'done'} {...rest} />
    </View>
  );
}

export const Row = ({ children, style, gap = space.md }: { children: ReactNode; style?: ViewStyle; gap?: number }) => (
  <View style={[{ flexDirection: 'row', alignItems: 'center', gap }, style]}>{children}</View>
);

export function Section({ title, right, children }: { title: string; right?: ReactNode; children: ReactNode }) {
  return (
    <View style={{ gap: space.sm }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <T v="small">{title.toUpperCase()}</T>
        {right}
      </Row>
      {children}
    </View>
  );
}

export function Stat({ label, value, sub, color }: { label: string; value: string; sub?: string; color?: string }) {
  return (
    <View style={{ flexGrow: 1, flexBasis: 0, minWidth: 90 }}>
      <T v="small">{label.toUpperCase()}</T>
      <T v="h2" color={color} style={{ fontVariant: ['tabular-nums'] }}>{value}</T>
      {sub ? <T v="small">{sub}</T> : null}
    </View>
  );
}

export function Item({ title, sub, right, onPress, onLongPress, icon, iconColor }: {
  title: string; icon?: IconName; iconColor?: string; sub?: string; right?: ReactNode; onPress?: () => void; onLongPress?: () => void;
}) {
  const c = useColors();
  return (
    <Press
      onPress={onPress}
      onLongPress={onLongPress}
      disabled={!onPress && !onLongPress}
      accessibilityLabel={sub ? `${title}, ${sub}` : title}
      style={{
        flexDirection: 'row', alignItems: 'center', paddingVertical: 12, gap: 12, minHeight: 48,
        borderBottomWidth: StyleSheet.hairlineWidth, borderColor: c.border,
      }}
    >
      {icon ? (
        <View style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: c.surface, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name={icon} size={18} color={iconColor ?? c.accent} />
        </View>
      ) : null}
      <View style={{ flex: 1 }}>
        <T v="body" numberOfLines={1}>{title}</T>
        {sub ? <T v="muted" numberOfLines={2}>{sub}</T> : null}
      </View>
      {right ?? (onPress ? <Ionicons name="chevron-forward" size={16} color={c.muted} /> : null)}
    </Press>
  );
}

export function Segmented<K extends string>({ value, options, onChange }: {
  value: K; options: { key: K; label: string }[]; onChange: (k: K) => void;
}) {
  const c = useColors();
  return (
    <Row gap={4} style={{ backgroundColor: c.surface, borderRadius: 10, padding: 3 }}>
      {options.map((o) => (
        <Pressable key={o.key} accessibilityRole="button" accessibilityState={{ selected: value === o.key }} hitSlop={{ top: 6, bottom: 6 }}
          onPress={() => { if (o.key !== value) haptic.select(); onChange(o.key); }} style={{
          // selected pill: lime tint + border + text so the choice is obvious at a glance
          flex: 1, paddingVertical: 8, minHeight: 36, justifyContent: 'center', borderRadius: 8, alignItems: 'center',
          backgroundColor: value === o.key ? `${c.accent}26` : 'transparent',
          borderWidth: 1.5, borderColor: value === o.key ? c.accent : 'transparent',
        }}>
          <Text style={{ color: value === o.key ? c.accent : c.muted, fontWeight: value === o.key ? '800' : '600', fontSize: 13 }}>{o.label}</Text>
        </Pressable>
      ))}
    </Row>
  );
}

export function Bar({ value, max, color }: { value: number; max: number; color?: string }) {
  const c = useColors();
  const pct = max > 0 ? Math.min(1, value / max) : 0;
  const p = useSharedValue(0);
  useEffect(() => { p.value = withTiming(pct, { duration: 650, easing: Easing.out(Easing.cubic) }); }, [pct, p]);
  const fill = useAnimatedStyle(() => ({ width: `${p.value * 100}%` }));
  return (
    // empty track: darker than the card plus a border, so an empty bar is still clearly a bar
    <View style={{ height: 8, backgroundColor: c.bg, borderRadius: 4, borderWidth: 1, borderColor: c.border, overflow: 'hidden' }}>
      <Animated.View style={[{ height: '100%', backgroundColor: color ?? c.accent, borderRadius: 4 }, fill]} />
    </View>
  );
}

/** Shimmer placeholders while a screen loads (instead of "Loading…" text). */
export function Loading({ cards = 3 }: { cards?: number }) {
  return (
    <Screen scroll={false}>
      {Array.from({ length: cards }, (_, i) => <SkeletonCard key={i} lines={i === 0 ? 3 : 2} variant="shimmer" />)}
    </Screen>
  );
}

/** ⓘ that opens an explanation, so help text lives off-screen until asked for. */
export function Info({ title, text, size = 16 }: { title: string; text: string; size?: number }) {
  const c = useColors();
  return (
    <Pressable hitSlop={14} accessibilityRole="button" accessibilityLabel={`About ${title}`} onPress={() => Alert.alert(title, text)}>
      <Ionicons name="information-circle-outline" size={size} color={c.muted} />
    </Pressable>
  );
}

export const Empty = ({ text }: { text: string }) => <T v="muted" style={{ paddingVertical: 8 }}>{text}</T>;

/** Soft rounded surface. `onPress` makes it tappable with a subtle press state. */
export function Card({ children, onPress, style, accent, accessibilityLabel }: {
  children: ReactNode; onPress?: () => void; style?: ViewStyle; accent?: boolean; accessibilityLabel?: string;
}) {
  const c = useColors();
  const base: ViewStyle = {
    backgroundColor: c.surface, borderRadius: 18, padding: space.lg, gap: space.sm,
    // every card gets a visible edge; highlighted ones switch it to lime
    borderWidth: accent ? 1.5 : 1, borderColor: accent ? c.accent : c.line,
  };
  if (!onPress) return <View style={[base, style]}>{children}</View>;
  return <Press onPress={onPress} accessibilityLabel={accessibilityLabel} style={[base, style ?? {}]}>{children}</Press>;
}

/** Settings-style row inside a Card: icon tile, title, optional subtitle and right element. */
export function RowItem({ icon, title, sub, right, onPress, color, last }: {
  icon: IconName; title: string; sub?: string; right?: ReactNode; onPress?: () => void; color?: string; last?: boolean;
}) {
  const c = useColors();
  return (
    <Press onPress={onPress} disabled={!onPress} accessibilityLabel={title} style={{
      flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, minHeight: 52,
      borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth, borderColor: c.border,
    }}>
      <View style={{ width: 34, height: 34, borderRadius: 10, backgroundColor: `${color ?? c.accent}22`, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name={icon} size={18} color={color ?? c.accent} />
      </View>
      <View style={{ flex: 1 }}>
        <T v="body">{title}</T>
        {sub ? <T v="small" numberOfLines={2}>{sub}</T> : null}
      </View>
      {right ?? (onPress ? <Ionicons name="chevron-forward" size={16} color={c.muted} /> : null)}
    </Press>
  );
}

/** Card with a titled header (optional icon + right-side element). Replaces bare floating sections. */
export function CardSection({ title, icon, color, right, children, style }: {
  title: string; icon?: IconName; color?: string; right?: ReactNode; children: ReactNode; style?: ViewStyle;
}) {
  const c = useColors();
  return (
    <Card style={style}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Row gap={8} style={{ flex: 1 }}>
          {icon ? <Ionicons name={icon} size={18} color={color ?? c.accent} /> : null}
          <T v="h3" style={{ flexShrink: 1 }}>{title}</T>
        </Row>
        {right ? <View style={{ flexShrink: 0 }}>{right}</View> : null}
      </Row>
      {children}
    </Card>
  );
}

/**
 * iOS-style grouped section: small caps title above a card, optional one-line footnote below.
 * Default card is tight for a list of RowItems; `fields` gives normal card padding for inputs and controls.
 */
export function Group({ title, footer, fields, children }: { title?: string; footer?: string; fields?: boolean; children: ReactNode }) {
  return (
    <View style={{ gap: 6 }}>
      {title ? <T v="small" style={{ paddingHorizontal: 4 }}>{title.toUpperCase()}</T> : null}
      <Card style={fields ? { gap: space.md } : { paddingVertical: 2, gap: 0 }}>{children}</Card>
      {footer ? <T v="small" style={{ paddingHorizontal: 4 }}>{footer}</T> : null}
    </View>
  );
}
