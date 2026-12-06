import { useState } from 'react';
import { Alert } from 'react-native';
import { router } from 'expo-router';
import { addManualRun, type RunMode } from '@/features/running/tracker';
import { useSettings } from '@/hooks/useSettings';
import { Btn, Input, Row, Screen, Segmented, T } from '@/components/ui';
import { distIn, num } from '@/utils/units';

export default function ManualRun() {
  const units = useSettings((s) => s.units);
  const [mode, setMode] = useState<RunMode>('treadmill');
  const [dist, setDist] = useState('');
  const [h, setH] = useState(''); const [m, setM] = useState(''); const [s, setS] = useState('');
  const [daysAgo, setDaysAgo] = useState('0');
  const [notes, setNotes] = useState('');

  async function save() {
    const d = num(dist);
    const dur = (num(h) ?? 0) * 3600 + (num(m) ?? 0) * 60 + (num(s) ?? 0);
    if (!d || d <= 0 || dur <= 0) return Alert.alert('Enter distance and duration');
    const ago = Math.max(0, Math.round(num(daysAgo) ?? 0));
    await addManualRun({ mode, distance_m: distIn(d, units), duration_s: dur, start_time: Date.now() - dur * 1000 - ago * 86_400_000, notes });
    router.back();
  }

  return (
    <Screen>
      <Segmented value={mode} onChange={setMode} options={[
        { key: 'treadmill', label: 'Treadmill' }, { key: 'indoor_walk', label: 'Indoor walk' }, { key: 'run', label: 'Run' }, { key: 'walk', label: 'Walk' },
      ]} />
      <Input label={`Distance (${units.distance})`} keyboardType="decimal-pad" value={dist} onChangeText={setDist} placeholder="5.0" />
      <T v="small">DURATION</T>
      <Row>
        <Input placeholder="h" keyboardType="number-pad" value={h} onChangeText={setH} />
        <Input placeholder="min" keyboardType="number-pad" value={m} onChangeText={setM} />
        <Input placeholder="sec" keyboardType="number-pad" value={s} onChangeText={setS} />
      </Row>
      <Input label="Days ago (0 = today)" keyboardType="number-pad" value={daysAgo} onChangeText={setDaysAgo} />
      <Input label="Notes" value={notes} onChangeText={setNotes} multiline />
      <Btn title="Save" icon="checkmark" onPress={save} />
      <T v="small">Manual entries have no GPS trace and are excluded from GPS-based records.</T>
    </Screen>
  );
}
