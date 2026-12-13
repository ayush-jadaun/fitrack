import { useState } from 'react';
import { View } from 'react-native';
import { Alert } from '@/components/Dialog';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { addManualRun, type RunMode } from '@/features/running/tracker';
import { useSettings } from '@/hooks/useSettings';
import { useColors } from '@/components/theme';
import { Card, Row, Segmented, T } from '@/components/ui';
import { FormScreen } from '@/features/fitness/FormScreen';
import { haptic } from '@/components/motion';
import { Input } from '@/components/nm/input';
import { Textarea } from '@/components/nm/textarea';
import { Tag } from '@/components/nm/tag';
import { Button } from '@/components/nm/button';
import { distIn, fmtDuration, num } from '@/utils/units';

const WHEN = [{ d: 0, label: 'Today' }, { d: 1, label: 'Yesterday' }, { d: 2, label: '2 days ago' }, { d: 3, label: '3 days ago' }];

export default function ManualRun() {
  const c = useColors();
  const units = useSettings((s) => s.units);
  const [mode, setMode] = useState<RunMode>('treadmill');
  const [dist, setDist] = useState('');
  const [h, setH] = useState(''); const [m, setM] = useState(''); const [s, setS] = useState('');
  const [daysAgo, setDaysAgo] = useState(0);
  const [notes, setNotes] = useState('');

  const d = num(dist) ?? 0;
  const dur = (num(h) ?? 0) * 3600 + (num(m) ?? 0) * 60 + (num(s) ?? 0);
  const pace = d > 0 && dur > 0 ? dur / d : 0;

  async function save() {
    if (d <= 0 || dur <= 0) return haptic.error(), Alert.alert('Enter distance and duration');
    await addManualRun({ mode, distance_m: distIn(d, units), duration_s: dur, start_time: Date.now() - dur * 1000 - daysAgo * 86_400_000, notes });
    haptic.success();
    router.back();
  }

  return (
    <FormScreen footer={
      <View style={{ flex: 1 }}>
        <Button size="lg" fullWidth disabled={d <= 0 || dur <= 0} onPress={save} iconLeft={<Ionicons name="checkmark" size={20} color={c.accentText} />}>
          {d > 0 && dur > 0 ? `Save · ${num(dist)} ${units.distance} in ${fmtDuration(dur)}` : 'Save'}
        </Button>
      </View>
    }>
      {/* four options: "Indoor walk" was truncated in a segmented control */}
      <Row gap={6} style={{ flexWrap: 'wrap' }}>
        {([['treadmill', 'Treadmill'], ['indoor_walk', 'Indoor walk'], ['run', 'Run'], ['walk', 'Walk']] as [RunMode, string][]).map(([k, l]) => (
          <Tag key={k} label={l} selected={mode === k} onPress={() => setMode(k)} />
        ))}
      </Row>
      <Card>
        <Input label="Distance" keyboardType="decimal-pad" value={dist} onChangeText={setDist} placeholder="5.0" suffixText={units.distance} selectTextOnFocus />
        <T v="small">DURATION</T>
        <Row gap={8}>
          <View style={{ flex: 1 }}><Input keyboardType="number-pad" value={h} onChangeText={setH} placeholder="0" suffixText="h" selectTextOnFocus /></View>
          <View style={{ flex: 1 }}><Input keyboardType="number-pad" value={m} onChangeText={setM} placeholder="30" suffixText="min" selectTextOnFocus /></View>
          <View style={{ flex: 1 }}><Input keyboardType="number-pad" value={s} onChangeText={setS} placeholder="0" suffixText="s" selectTextOnFocus /></View>
        </Row>
        {pace > 0 && (
          <Row gap={6}><Ionicons name="speedometer-outline" size={16} color={c.accent} />
            <T v="small" color={c.text}>{fmtDuration(dur)} · pace {fmtDuration(pace)} /{units.distance}</T></Row>
        )}
      </Card>
      <Card>
        <T v="small">WHEN</T>
        <Row gap={6} style={{ flexWrap: 'wrap' }}>
          {WHEN.map((w) => <Tag key={w.d} label={w.label} selected={daysAgo === w.d} onPress={() => setDaysAgo(w.d)} />)}
        </Row>
        <Textarea label="Notes" value={notes} onChangeText={setNotes} placeholder="Optional: incline, how it felt…" minRows={2} maxRows={5} />
      </Card>
    </FormScreen>
  );
}
