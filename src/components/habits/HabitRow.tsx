import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { setLog, type HabitStatus } from '@/database/repositories/habits';
import { streakLabel } from '@/features/habits/logic';
import { Alert } from '@/components/Dialog';
import { haptic } from '@/components/motion';
import { useColors } from '@/components/theme';
import { Row, T } from '@/components/ui';

export const HABIT_ICONS = [
  'checkmark-circle', 'water', 'book', 'barbell', 'walk', 'bed', 'leaf', 'heart', 'sunny', 'moon', 'cafe', 'fast-food',
  'logo-no-smoking', 'phone-portrait', 'musical-notes', 'pencil', 'code-slash', 'cash', 'happy', 'flame',
] as const;
export const HABIT_COLORS = ['#C6F432', '#4ADE80', '#4FC3F7', '#A78BFA', '#F472B6', '#FACC15', '#FB923C', '#FF5A5F'];

export function HabitIcon({ icon, color, size = 38 }: { icon: string; color: string; size?: number }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: `${color}26`, alignItems: 'center', justifyContent: 'center' }}>
      <Ionicons name={icon as keyof typeof Ionicons.glyphMap} size={size * 0.5} color={color} />
    </View>
  );
}

/**
 * One habit with its one-tap action: tick (yes/no, weekly), +1 (counted, hold for −1), or "Slipped" for quit
 * habits (hold to undo). `day` defaults to today's state already in `h`.
 */
export function HabitRow({ h, day, onChange, sub }: { h: HabitStatus; day: string; onChange: () => void; sub?: string }) {
  const c = useColors();
  const set = async (v: number) => { haptic.tap(); await setLog(h.id, day, v); onChange(); };
  const detail = sub ?? [h.progress, h.streak ? `🔥 ${streakLabel(h.kind, h.streak)}` : ''].filter(Boolean).join(' · ');

  let action;
  if (h.kind === 'count') {
    action = (
      <Pressable onPress={() => set(h.value + 1)} onLongPress={() => set(h.value - 1)} hitSlop={8}
        accessibilityLabel={`Add one to ${h.name}`}
        style={{ minWidth: 52, height: 36, borderRadius: 18, paddingHorizontal: 10, alignItems: 'center', justifyContent: 'center',
          backgroundColor: h.done ? h.color : `${h.color}26` }}>
        <T v="small" color={h.done ? '#0B0B0C' : c.text} style={{ fontWeight: '800' }}>{h.done ? '✓' : '+1'}</T>
      </Pressable>
    );
  } else if (h.kind === 'quit') {
    action = (
      <Pressable hitSlop={8} accessibilityLabel={`Log a slip for ${h.name}`}
        onLongPress={() => h.value > 0 && set(h.value - 1)}
        onPress={() => Alert.alert(`Slipped on "${h.name}"?`, 'It resets your clean streak. Hold the button to undo.', [
          { text: 'Cancel', style: 'cancel' }, { text: 'Log slip', style: 'destructive', onPress: () => set(h.value + 1) },
        ])}
        style={{ height: 36, borderRadius: 18, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: h.value ? c.danger : c.line }}>
        <T v="small" color={h.value ? c.danger : c.muted} style={{ fontWeight: '700' }}>{h.value ? `${h.value} slip${h.value > 1 ? 's' : ''}` : 'Slipped'}</T>
      </Pressable>
    );
  } else {
    action = (
      <Pressable onPress={() => set(h.value ? 0 : 1)} hitSlop={8} accessibilityLabel={`${h.value ? 'Untick' : 'Tick'} ${h.name}`}
        style={{ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center',
          backgroundColor: h.value ? h.color : 'transparent', borderWidth: 2, borderColor: h.value ? h.color : c.line }}>
        {h.value ? <Ionicons name="checkmark" size={20} color="#0B0B0C" /> : null}
      </Pressable>
    );
  }

  return (
    <Row gap={12}>
      <Pressable onPress={() => router.push({ pathname: '/habits/[id]', params: { id: h.id } })} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <HabitIcon icon={h.icon} color={h.color} />
        <View style={{ flex: 1 }}>
          <T color={h.done && h.kind !== 'quit' ? c.muted : c.text} numberOfLines={1}>{h.name}</T>
          {detail ? <T v="small" numberOfLines={1}>{detail}</T> : null}
        </View>
      </Pressable>
      {action}
    </Row>
  );
}
