import { Pressable, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { markSlot, setRecordStatus, subjectStats, type DayClass, type Status } from '@/database/repositories/attendance';
import { Alert } from '@/components/Dialog';
import { haptic } from '@/components/motion';
import { useColors } from '@/components/theme';
import { Row, T } from '@/components/ui';

const BUTTONS: { s: Status; icon: keyof typeof Ionicons.glyphMap; label: string }[] = [
  { s: 'present', icon: 'checkmark', label: 'Present' },
  { s: 'absent', icon: 'close', label: 'Absent' },
  { s: 'cancelled', icon: 'remove', label: 'Cancelled' },
];

/** Mark one class, then warn if that subject just fell to (or below) its minimum. */
export async function markClass(c: DayClass, day: string, status: Status) {
  haptic.select();
  if (c.record_id && c.extra) await setRecordStatus(c.record_id, status);
  else if (c.slot_id) await markSlot(c.subject_id, c.slot_id, day, c.start ?? '', status);
  if (status !== 'absent') return;
  const s = (await subjectStats()).stats.find((x) => x.id === c.subject_id);
  if (!s || s.pct == null) return;
  if (s.standing === 'risk') {
    haptic.error();
    Alert.alert(`${s.name}: ${Math.round(s.pct)}%`, `Below your ${s.min_pct}% minimum. Attend the next ${s.need} class${s.need === 1 ? '' : 'es'} to get back.`);
  } else if (s.standing === 'edge') {
    Alert.alert(`${s.name}: ${Math.round(s.pct)}%`, `That was your last spare class. One more absence drops you below ${s.min_pct}%.`);
  }
}

/** A day's classes with one-tap Present / Absent / Cancelled. */
export function DayClasses({ classes, day, onChange }: { classes: DayClass[]; day: string; onChange: () => void }) {
  const c = useColors();
  const tone: Record<Status, string> = { present: c.good, absent: c.danger, cancelled: c.muted };
  return (
    <View style={{ gap: 10 }}>
      {classes.map((k) => (
        <Row key={k.key} gap={10}>
          <View style={{ width: 46 }}>
            <T v="small" color={c.text}>{k.start ?? 'extra'}</T>
            {k.end_time ? <T v="small">{k.end_time}</T> : null}
          </View>
          <View style={{ flex: 1 }}>
            <T numberOfLines={1}>{k.name}</T>
            <T v="small">{k.extra ? 'Extra class' : k.kind === 'lab' ? 'Lab' : 'Lecture'}</T>
          </View>
          <Row gap={6}>
            {BUTTONS.map((b) => {
              const on = k.status === b.s;
              return (
                <Pressable key={b.s} accessibilityLabel={`${b.label}: ${k.name}`} accessibilityState={{ selected: on }} hitSlop={4}
                  onPress={() => markClass(k, day, b.s).then(onChange)}
                  style={{
                    width: 36, height: 36, borderRadius: 18, // + hitSlop 4 = 44pt alignItems: 'center', justifyContent: 'center',
                    backgroundColor: on ? tone[b.s] : 'transparent', borderWidth: 1.5, borderColor: on ? tone[b.s] : c.line,
                  }}>
                  <Ionicons name={b.icon} size={17} color={on ? c.bg : c.muted} />
                </Pressable>
              );
            })}
          </Row>
        </Row>
      ))}
    </View>
  );
}
