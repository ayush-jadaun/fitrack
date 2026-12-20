import { useEffect, type ComponentProps } from 'react';
import { ActivityIndicator, Pressable, Text, View, type ViewStyle } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { dw } from '@/features/dreamwalker/theme';
import { fmtSize } from '@/features/dreamwalker/protocol';
import type { Agent, Ask, Link, Msg } from '@/features/dreamwalker/store';

type IconName = ComponentProps<typeof Ionicons>['name'];

/** Orbi's presence: a ring that breathes while it's live. Amber = needs you, dashed = caution mode. */
export function Orb({ agent, size = 64, needsYou, caution }: { agent: Agent; size?: number; needsYou?: boolean; caution?: boolean }) {
  const pulse = useSharedValue(1);
  const still = useReducedMotion();
  const live = agent !== 'idle';
  useEffect(() => {
    if (live && !still) pulse.value = withRepeat(withTiming(agent === 'listening' ? 1.12 : 1.06, { duration: agent === 'thinking' ? 900 : 600 }), -1, true);
    else { cancelAnimation(pulse); pulse.value = withTiming(1); }
  }, [agent, live, still, pulse]);
  const ring = useAnimatedStyle(() => ({ transform: [{ scale: pulse.value }] }));
  const color = needsYou ? dw.att : live ? dw.acc : dw.tx3;
  return (
    <View style={{ width: size * 1.3, height: size * 1.3, alignItems: 'center', justifyContent: 'center' }}>
      {caution && <View style={{ position: 'absolute', width: size * 1.28, height: size * 1.28, borderRadius: size, borderWidth: 2, borderStyle: 'dashed', borderColor: dw.att }} />}
      <Animated.View accessibilityLabel={`Orbi is ${needsYou ? 'waiting for you' : agent}`} style={[{
        width: size, height: size, borderRadius: size / 2, borderWidth: Math.max(2, size / 22), borderColor: color,
        backgroundColor: dw.surf, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: size / 7,
      }, ring]}>
        {/* eyes, as on the PWA's portable Orbi */}
        <View style={{ width: size / 8, height: size / 4, borderRadius: size, backgroundColor: dw.tx, marginTop: -size / 10 }} />
        <View style={{ width: size / 8, height: size / 4, borderRadius: size, backgroundColor: dw.tx, marginTop: -size / 10 }} />
      </Animated.View>
    </View>
  );
}

const LINK_TEXT: Record<Link, string> = {
  restoring: 'starting…', unpaired: 'not paired', connecting: 'connecting…', online: 'laptop online',
  'laptop-offline': 'laptop offline', offline: 'no connection, retrying…', 'bad-code': 'pairing code refused',
};
export function StatusDot({ link }: { link: Link }) {
  const color = link === 'online' ? dw.acc : link === 'connecting' || link === 'restoring' ? dw.tx3 : dw.err;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color }} />
      <Text style={{ color: dw.tx2, fontSize: 13 }}>{LINK_TEXT[link]}</Text>
    </View>
  );
}

export function Bubble({ m, onOpenFile, opening }: { m: Msg; onOpenFile?(m: Msg): void; opening?: boolean }) {
  if (m.from === 'event') return <Text style={{ color: dw.tx3, fontSize: 12, alignSelf: 'flex-start' }}>{m.text}</Text>;
  if (m.from === 'file' && m.file) {
    return (
      <Pressable onPress={() => onOpenFile?.(m)} disabled={opening} accessibilityRole="button" accessibilityLabel={`Open ${m.file.name}`}
        style={{ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 14, borderWidth: 1, borderColor: dw.acc, backgroundColor: dw.accWash, maxWidth: '85%' }}>
        {opening ? <ActivityIndicator color={dw.acc} size="small" /> : <Ionicons name="document-attach" size={18} color={dw.acc} />}
        <View style={{ flexShrink: 1 }}>
          <Text style={{ color: dw.acc, fontWeight: '700' }} numberOfLines={1}>{m.file.name}</Text>
          <Text style={{ color: dw.tx3, fontSize: 12 }}>{[fmtSize(m.file.size), 'tap to open or save'].filter(Boolean).join(' · ')}</Text>
        </View>
      </Pressable>
    );
  }
  const mine = m.from === 'you';
  return (
    <View style={{ alignSelf: mine ? 'flex-end' : 'flex-start', maxWidth: '84%', gap: 2 }}>
      <View style={{
        paddingHorizontal: 14, paddingVertical: 10, borderRadius: 18,
        borderBottomRightRadius: mine ? 4 : 18, borderBottomLeftRadius: mine ? 18 : 4,
        backgroundColor: mine ? '#1d3b47' : dw.surf, borderWidth: mine ? 0 : 1, borderColor: dw.line,
      }}>
        <Text style={{ color: dw.tx, fontSize: 15, lineHeight: 21 }} selectable>{m.text}</Text>
      </View>
      {m.failed && <Text style={{ color: dw.err, fontSize: 11, alignSelf: 'flex-end' }}>Not sent</Text>}
    </View>
  );
}

/** Amber strip above the chat: the one thing that must not be missed. Tapping opens the full prompt. */
export function AskBanner({ asks, onPress }: { asks: Ask[]; onPress(): void }) {
  if (!asks.length) return null;
  const a = asks[asks.length - 1];
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`Orbi needs your confirmation: ${a.summary}`}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 14, borderWidth: 1, borderColor: dw.att, backgroundColor: dw.attWash }}>
      <Ionicons name="alert-circle" size={20} color={dw.att} />
      <View style={{ flex: 1 }}>
        <Text style={{ color: dw.att, fontWeight: '700', fontSize: 13 }}>{asks.length > 1 ? `${asks.length} things need you` : 'Waiting for your yes'}</Text>
        <Text style={{ color: dw.tx, fontSize: 14 }} numberOfLines={1}>{a.summary}</Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={dw.att} />
    </Pressable>
  );
}

export function DwButton({ title, onPress, kind = 'primary', disabled, style, icon }: {
  title: string; onPress(): void; kind?: 'primary' | 'secondary' | 'attention' | 'danger'; disabled?: boolean; style?: ViewStyle; icon?: IconName;
}) {
  const bg = { primary: dw.acc, secondary: 'transparent', attention: dw.att, danger: dw.err }[kind];
  const fg = kind === 'secondary' ? dw.tx : kind === 'danger' ? '#fff' : '#0a0c0e';
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityState={{ disabled }}
      style={({ pressed }) => [{
        minHeight: 48, paddingHorizontal: 18, borderRadius: 14, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8,
        backgroundColor: bg, borderWidth: kind === 'secondary' ? 1 : 0, borderColor: dw.line2, opacity: disabled ? 0.4 : pressed ? 0.8 : 1,
      }, style]}>
      {icon && <Ionicons name={icon} size={18} color={fg} />}
      <Text style={{ color: fg, fontWeight: '700', fontSize: 15 }}>{title}</Text>
    </Pressable>
  );
}

export function IconBtn({ name, label, onPress, disabled, filled, size = 44 }: { name: IconName; label: string; onPress(): void; disabled?: boolean; filled?: boolean; size?: number }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={label} hitSlop={6}
      style={{ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: filled ? dw.acc : dw.surf2, opacity: disabled ? 0.4 : 1 }}>
      <Ionicons name={name} size={size * 0.45} color={filled ? '#0a0c0e' : dw.tx} />
    </Pressable>
  );
}
