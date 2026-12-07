import { useState } from 'react';
import { Pressable, TextInput } from 'react-native';
import { Alert } from '@/components/Dialog';
import { useColors } from './theme';
import { Input, Row, T } from './ui';
import { num } from '@/utils/units';

export const DAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
export const validTime = (s: string) => /^([01]?\d|2[0-3]):[0-5]\d$/.test(s);

/** Number field that commits on blur so typing never fights re-renders. */
export function NumField({ label, value, onCommit }: { label: string; value: number | null; onCommit: (n: number | null) => void }) {
  const [v, setV] = useState(value == null ? '' : `${value}`);
  return <Input label={label} keyboardType="decimal-pad" value={v} onChangeText={setV} onEndEditing={() => onCommit(num(v))} />;
}

/** Small pill showing a HH:MM time; tap to type a new one. */
export function TimePill({ value, onCommit }: { value: string; onCommit: (t: string) => void }) {
  const c = useColors();
  const [v, setV] = useState(value);
  return (
    <TextInput value={v} onChangeText={setV} keyboardType="numbers-and-punctuation" selectTextOnFocus maxLength={5}
      onEndEditing={() => (validTime(v) ? onCommit(v.padStart(5, '0')) : (Alert.alert('Use 24h time, e.g. 07:30'), setV(value)))}
      style={{ backgroundColor: c.surface2, color: c.text, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6, fontWeight: '700', fontVariant: ['tabular-nums'], minWidth: 64, textAlign: 'center' }} />
  );
}

export function DayPicker({ value, onChange }: { value: number[]; onChange: (d: number[]) => void }) {
  const c = useColors();
  return (
    <Row gap={6} style={{ justifyContent: 'space-between' }}>
      {DAYS.map((d, i) => {
        const on = value.includes(i);
        return (
          <Pressable key={i} onPress={() => onChange(on ? value.filter((x) => x !== i) : [...value, i].sort())}
            style={{ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? c.accent : c.surface2 }}>
            <T v="h3" color={on ? c.accentText : c.muted}>{d}</T>
          </Pressable>
        );
      })}
    </Row>
  );
}
