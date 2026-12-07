import { useState } from 'react';
import { Alert, Image, Pressable, ScrollView, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { useLocalSearchParams } from 'expo-router';
import {
  TAPE, type Photo, addMeasurement, addPhoto, deleteMeasurement, deletePhoto, labelOf, latestValue, listPhotos, measurementTypes, photoUri, series,
} from '@/database/repositories/body';
import { avgSince, trendChange, trendLine } from '@/features/body/trend';
import { useQuery } from '@/hooks/useQuery';
import { useSettings } from '@/hooks/useSettings';
import { useColors } from '@/components/theme';
import { Btn, Input, Item, Row, Screen, Section, Segmented, Stat, T } from '@/components/ui';
import { LineChart } from '@/components/charts';
import { fmtWeight, lengthIn, lengthOut, num, round, weightIn, weightOut } from '@/utils/units';

type Tab = 'weight' | 'tape' | 'comp' | 'photos';

export default function Body() {
  const c = useColors();
  const { units, profile } = useSettings();
  const params = useLocalSearchParams<{ tab?: Tab }>();
  const [tab, setTab] = useState<Tab>(params.tab ?? 'weight');
  const [val, setVal] = useState('');
  const [note, setNote] = useState('');
  const [tapeType, setTapeType] = useState<string>('waist');
  const [custom, setCustom] = useState('');
  const [compare, setCompare] = useState<Photo[]>([]);

  const { data, reload } = useQuery(async () => {
    const [weights, types, photos, bf, rhr, sleep] = await Promise.all([
      series('weight'), measurementTypes(), listPhotos(), latestValue('body_fat'), latestValue('resting_hr'), latestValue('sleep_h'),
    ]);
    const tape = await series(tapeType);
    return { weights, types, photos, tape, bf, rhr, sleep };
  }, [tapeType]);

  if (!data) return <Screen><T v="muted">Loading…</T></Screen>;
  const w = data.weights;
  const cur = w[w.length - 1]?.value ?? null;
  const prevW = w[w.length - 2]?.value ?? null;
  const tl = trendLine(w);
  const bmi = cur && profile.heightCm ? cur / (profile.heightCm / 100) ** 2 : null;

  const save = async (type: string, raw: string, conv: (n: number) => number = (n) => n) => {
    const n = num(raw);
    if (n == null || n <= 0) return Alert.alert('Enter a valid number');
    await addMeasurement(type, conv(n), { notes: note || undefined });
    setVal(''); setNote(''); reload();
  };

  const pickPhoto = (pose: Photo['pose']) => Alert.alert(`${pose[0].toUpperCase() + pose.slice(1)} photo`, undefined, [
    { text: 'Camera', onPress: async () => {
      if (!(await ImagePicker.requestCameraPermissionsAsync()).granted) return;
      const r = await ImagePicker.launchCameraAsync({ quality: 0.6 });
      if (!r.canceled) { await addPhoto(pose, r.assets[0].uri); reload(); }
    } },
    { text: 'Gallery', onPress: async () => {
      const r = await ImagePicker.launchImageLibraryAsync({ quality: 0.6, mediaTypes: ['images'] });
      if (!r.canceled) { await addPhoto(pose, r.assets[0].uri); reload(); }
    } },
    { text: 'Cancel', style: 'cancel' },
  ]);

  const tapeTypes = [...TAPE, ...data.types.filter((t) => t.startsWith('custom:'))];

  return (
    <Screen>
      <Segmented value={tab} onChange={setTab} options={[
        { key: 'weight', label: 'Weight' }, { key: 'tape', label: 'Tape' }, { key: 'comp', label: 'Comp.' }, { key: 'photos', label: 'Photos' },
      ]} />

      {tab === 'weight' && (<>
        <Row style={{ flexWrap: 'wrap' }}>
          <Stat label="Current" value={fmtWeight(cur, units)} color={c.accent} />
          <Stat label="Previous" value={fmtWeight(prevW, units)} sub={cur != null && prevW != null ? `${cur - prevW >= 0 ? '+' : ''}${round(weightOut(cur - prevW, units), 1)}` : undefined} />
          <Stat label="7-day avg" value={fmtWeight(avgSince(w, 7), units)} />
        </Row>
        <Row style={{ flexWrap: 'wrap' }}>
          <Stat label="30-day trend" value={(() => { const d = trendChange(w, 30); return d == null ? '—' : `${d >= 0 ? '+' : ''}${round(weightOut(d, units), 1)} ${units.weight}`; })()} />
          <Stat label="Overall" value={w.length > 1 ? `${tl[tl.length - 1].y - w[0].value >= 0 ? '+' : ''}${round(weightOut(tl[tl.length - 1].y - w[0].value, units), 1)} ${units.weight}` : '—'} sub={w[0] ? `since ${new Date(w[0].recorded_at).toLocaleDateString()}` : undefined} />
        </Row>
        {w.length > 1 && <LineChart points={w.map((p) => ({ x: p.recorded_at, y: weightOut(p.value, units) }))} trend={tl.map((p) => ({ x: p.x, y: weightOut(p.y, units) }))} />}
        <T v="small">Bold line = trend (smoothed). Daily numbers swing with water and food; judge progress by the trend.</T>
        <Row>
          <Input placeholder={`Weight (${units.weight})`} keyboardType="decimal-pad" value={val} onChangeText={setVal} />
          <Btn title="Log" icon="add" onPress={() => save('weight', val, (n) => weightIn(n, units))} />
        </Row>
        <Input placeholder="Note (optional)" value={note} onChangeText={setNote} />
        <Section title="Entries">
          {[...w].reverse().slice(0, 30).map((m) => (
            <Item key={m.id} title={fmtWeight(m.value, units)} sub={`${new Date(m.recorded_at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}${m.notes ? ` · ${m.notes}` : ''}`}
              onLongPress={() => Alert.alert('Delete entry?', undefined, [{ text: 'Cancel' }, { text: 'Delete', style: 'destructive', onPress: () => deleteMeasurement(m.id).then(reload) }])} />
          ))}
        </Section>
      </>)}

      {tab === 'tape' && (<>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
          {tapeTypes.map((t) => <Btn key={t} small kind={tapeType === t ? 'primary' : 'secondary'} title={labelOf(t)} onPress={() => setTapeType(t)} />)}
        </ScrollView>
        <Row>
          <Input placeholder={`${labelOf(tapeType)} (${units.length})`} keyboardType="decimal-pad" value={val} onChangeText={setVal} />
          <Btn title="Log" icon="add" onPress={() => save(tapeType, val, (n) => lengthIn(n, units))} />
        </Row>
        {data.tape.length > 1 && <LineChart points={data.tape.map((p) => ({ x: p.recorded_at, y: lengthOut(p.value, units) }))} />}
        {data.tape.length > 0 && (
          <T v="muted">
            Latest {round(lengthOut(data.tape[data.tape.length - 1].value, units), 1)} {units.length} · change {round(lengthOut(data.tape[data.tape.length - 1].value - data.tape[0].value, units), 1)} {units.length} since {new Date(data.tape[0].recorded_at).toLocaleDateString()}
          </T>
        )}
        {[...data.tape].reverse().slice(0, 20).map((m) => (
          <Item key={m.id} title={`${round(lengthOut(m.value, units), 1)} ${units.length}`} sub={new Date(m.recorded_at).toLocaleDateString()}
            onLongPress={() => Alert.alert('Delete entry?', undefined, [{ text: 'Cancel' }, { text: 'Delete', style: 'destructive', onPress: () => deleteMeasurement(m.id).then(reload) }])} />
        ))}
        <Section title="Custom measurement">
          <Row>
            <Input placeholder="Name, e.g. Calf" value={custom} onChangeText={setCustom} />
            <Btn small kind="secondary" title="Add" onPress={() => { if (custom.trim()) { setTapeType(`custom:${custom.trim()}`); setCustom(''); } }} />
          </Row>
        </Section>
      </>)}

      {tab === 'comp' && (<>
        <Row style={{ flexWrap: 'wrap' }}>
          <Stat label="Body fat" value={data.bf != null ? `${data.bf}%` : '—'} sub="manual entry" />
          <Stat label="Resting HR" value={data.rhr != null ? `${data.rhr} bpm` : '—'} sub="manual entry" />
          <Stat label="Sleep" value={data.sleep != null ? `${data.sleep} h` : '—'} sub="manual entry" />
          <Stat label="BMI" value={bmi ? bmi.toFixed(1) : '—'} sub={profile.heightCm ? 'calculated, not measured' : 'set height in Settings'} />
        </Row>
        {(['body_fat', 'resting_hr', 'sleep_h'] as const).map((t) => (
          <CompRow key={t} type={t} onSave={(v) => save(t, v)} />
        ))}
        <T v="small">Body-fat % is shown exactly as entered (scale, calipers, DEXA). FitOS never presents an estimate as a measurement.</T>
      </>)}

      {tab === 'photos' && (<>
        <Row>{(['front', 'side', 'back'] as const).map((p) => <Btn key={p} small kind="secondary" icon="camera-outline" title={p} onPress={() => pickPhoto(p)} style={{ flex: 1 }} />)}</Row>
        <T v="small">Photos are stored only inside FitOS on this device (and in your backups). Tap two photos to compare.</T>
        {compare.length === 2 && (
          <Row gap={6}>
            {compare.map((p) => (
              <View key={p.id} style={{ flex: 1 }}>
                <Image source={{ uri: photoUri(p) }} style={{ width: '100%', aspectRatio: 3 / 4, borderRadius: 10 }} />
                <T v="small" style={{ textAlign: 'center' }}>{new Date(p.recorded_at).toLocaleDateString()} · {p.pose}</T>
              </View>
            ))}
          </Row>
        )}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {data.photos.map((p) => {
            const on = compare.some((x) => x.id === p.id);
            return (
              <Pressable key={p.id} style={{ width: '31.5%' }}
                onPress={() => setCompare(on ? compare.filter((x) => x.id !== p.id) : [...compare, p].slice(-2))}
                onLongPress={() => Alert.alert('Delete photo?', undefined, [{ text: 'Cancel' }, { text: 'Delete', style: 'destructive', onPress: () => deletePhoto(p).then(reload) }])}>
                <Image source={{ uri: photoUri(p) }} style={{ width: '100%', aspectRatio: 3 / 4, borderRadius: 8, borderWidth: on ? 3 : 0, borderColor: c.accent }} />
                <T v="small">{new Date(p.recorded_at).toLocaleDateString([], { day: 'numeric', month: 'short' })} · {p.pose}</T>
              </Pressable>
            );
          })}
        </View>
      </>)}
    </Screen>
  );
}

function CompRow({ type, onSave }: { type: string; onSave: (v: string) => Promise<void> }) {
  const [v, setV] = useState('');
  const unit = { body_fat: '%', resting_hr: 'bpm', sleep_h: 'h' }[type];
  return (
    <Row>
      <Input placeholder={`${labelOf(type)} (${unit})`} keyboardType="decimal-pad" value={v} onChangeText={setV} />
      <Btn small title="Log" icon="add" onPress={() => onSave(v).then(() => setV(''))} />
    </Row>
  );
}
