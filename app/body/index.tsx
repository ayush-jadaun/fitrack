import { useState } from 'react';
import { Image, Pressable, ScrollView, View } from 'react-native';
import { Alert } from '@/components/Dialog';
import * as ImagePicker from 'expo-image-picker';
import { useLocalSearchParams } from 'expo-router';
import {
  TAPE, type Measurement, type Photo, addMeasurement, addPhoto, deleteMeasurement, deletePhoto, restoreMeasurement, labelOf, latestValue, listPhotos, measurementTypes, photoUri, series,
} from '@/database/repositories/body';
import { avgSince, trendChange, trendLine } from '@/features/body/trend';
import { useQuery } from '@/hooks/useQuery';
import { useSettings } from '@/hooks/useSettings';
import { useColors } from '@/components/theme';
import { Btn, Card, CardSection, Icon, Input, Row, Segmented, Stat, T, Loading, Info } from '@/components/ui';
import { FormScreen } from '@/features/fitness/FormScreen';
import { Tag } from '@/components/nm/tag';
import { EmptyState } from '@/components/nm/empty-state';
import { LineChart } from '@/components/charts';
import { haptic } from '@/components/motion';
import { toast } from '@/components/undo';
import { ReminderBell } from '@/components/ReminderBell';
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

  if (!data) return <Loading />;
  const w = data.weights;
  const cur = w[w.length - 1]?.value ?? null;
  const prevW = w[w.length - 2]?.value ?? null;
  const tl = trendLine(w);
  const bmi = cur && profile.heightCm ? cur / (profile.heightCm / 100) ** 2 : null;

  const save = async (type: string, raw: string, conv: (n: number) => number = (n) => n) => {
    const n = num(raw);
    if (n == null || n <= 0) { haptic.error(); return Alert.alert('Enter a valid number'); }
    await addMeasurement(type, conv(n), { notes: note || undefined });
    haptic.success();
    setVal(''); setNote(''); reload();
  };
  // instant delete, Undo in the toast
  const del = async (m: Measurement) => {
    haptic.heavy();
    await deleteMeasurement(m.id); reload();
    toast(`Deleted ${labelOf(m.type).toLowerCase()} entry`, async () => { await restoreMeasurement(m); reload(); });
  };

  const pickPhoto = (pose: Photo['pose']) => Alert.alert(`${pose[0].toUpperCase() + pose.slice(1)} photo`, undefined, [
    { text: 'Camera', onPress: async () => {
      if (!(await ImagePicker.requestCameraPermissionsAsync()).granted) return;
      const r = await ImagePicker.launchCameraAsync({ quality: 0.6 });
      if (!r.canceled) { await addPhoto(pose, r.assets[0].uri); haptic.success(); reload(); }
    } },
    { text: 'Gallery', onPress: async () => {
      const r = await ImagePicker.launchImageLibraryAsync({ quality: 0.6, mediaTypes: ['images'] });
      if (!r.canceled) { await addPhoto(pose, r.assets[0].uri); reload(); }
    } },
    { text: 'Cancel', style: 'cancel' },
  ]);

  const tapeTypes = [...TAPE, ...data.types.filter((t) => t.startsWith('custom:'))];

  return (
    <FormScreen sticky={
      <Segmented value={tab} onChange={(k) => { haptic.select(); setTab(k); }} options={[
        { key: 'weight', label: 'Weight' }, { key: 'tape', label: 'Tape' }, { key: 'comp', label: 'Comp.' }, { key: 'photos', label: 'Photos' },
      ]} />
    }>

      {tab === 'weight' && (() => {
        const d30 = trendChange(w, 30);
        const overall = w.length > 1 ? tl[tl.length - 1].y - w[0].value : null;
        const delta = cur != null && prevW != null ? cur - prevW : null;
        const chip = (v: number | null, label: string) => (
          <View style={{ flex: 1, backgroundColor: c.surface2, borderRadius: 12, padding: 10, gap: 2 }}>
            <T v="small">{label}</T>
            <T v="h3" color={v == null ? c.muted : v <= 0 ? c.good : c.carbs}>{v == null ? '—' : `${v > 0 ? '+' : ''}${round(weightOut(v, units), 1)} ${units.weight}`}</T>
          </View>
        );
        return (<>
          {/* hero: current weight + changes */}
          <Card>
            <T v="small">CURRENT WEIGHT</T>
            <Row style={{ alignItems: 'flex-end' }}>
              <T v="huge" style={{ fontSize: 52 }}>{cur != null ? round(weightOut(cur, units), 1) : '—'}</T>
              <T v="h2" color={c.muted} style={{ marginBottom: 10 }}>{units.weight}</T>
            </Row>
            <T v="small">7-day average {fmtWeight(avgSince(w, 7), units)}</T>
            <Row gap={8}>{chip(delta, 'Since last')}{chip(d30, '30-day trend')}{chip(overall, 'Overall')}</Row>
            {w.length > 1
              ? <LineChart points={w.map((p) => ({ x: p.recorded_at, y: weightOut(p.value, units) }))} trend={tl.map((p) => ({ x: p.x, y: weightOut(p.y, units) }))} />
              : <T v="small">Weigh in on a few mornings to see your trend line.</T>}
          </Card>

          <CardSection title="Log weight" icon="scale" color={c.fat} right={<Row gap={10}><Info title="Weighing tips" text="Weigh in the morning, after the bathroom, before food. Judge progress by the trend line, not single days. Weights from a smart scale in Apple Health import automatically." /><ReminderBell kind="weighIn" size={18} /></Row>}>
            <Row>
              <Input placeholder="0.0" suffixText={units.weight} keyboardType="decimal-pad" value={val} onChangeText={setVal} selectTextOnFocus />
              <Btn title="Save" icon="checkmark" onPress={() => save('weight', val, (n) => weightIn(n, units))} />
            </Row>
            <Input placeholder="Note (optional)" value={note} onChangeText={setNote} />
          </CardSection>

          {w.length > 0 && (
            <CardSection title="History" icon="time-outline" color={c.muted}>
              {[...w].reverse().slice(0, 30).map((m, i, a) => (
                <Pressable key={m.id} onLongPress={() => del(m)}
                  style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8, borderTopWidth: i ? 1 : 0, borderColor: c.border }}>
                  <T v="muted" numberOfLines={1} style={{ flex: 1 }}>{new Date(m.recorded_at).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })}{m.notes ? ` · ${m.notes}` : ''}</T>
                  <T v="h3">{fmtWeight(m.value, units)}</T>
                </Pressable>
              ))}
              <T v="small">Hold an entry to delete it.</T>
            </CardSection>
          )}
        </>);
      })()}

      {tab === 'tape' && (<>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
          {tapeTypes.map((t) => <Tag key={t} label={labelOf(t)} selected={tapeType === t} onPress={() => { haptic.select(); setTapeType(t); }} />)}
        </ScrollView>
        <CardSection title={`Log ${labelOf(tapeType).toLowerCase()}`} icon="resize-outline">
          <Row>
            <Input placeholder="0.0" suffixText={units.length} keyboardType="decimal-pad" value={val} onChangeText={setVal} selectTextOnFocus />
            <Btn title="Log" icon="add" onPress={() => save(tapeType, val, (n) => lengthIn(n, units))} />
          </Row>
        </CardSection>
        {data.tape.length === 0 ? (
          <EmptyState variant="compact" icon={<Icon name="resize-outline" size={28} color={c.muted} />} title={`No ${labelOf(tapeType).toLowerCase()} entries yet`}
            description="Measure at the same spot, same time of day, relaxed. Once a week is plenty." />
        ) : (
          <CardSection title="History" icon="time-outline" color={c.muted}
            right={<T v="small">{`${round(lengthOut(data.tape[data.tape.length - 1].value - data.tape[0].value, units), 1)} ${units.length} since ${new Date(data.tape[0].recorded_at).toLocaleDateString([], { day: 'numeric', month: 'short' })}`}</T>}>
            {data.tape.length > 1 && <LineChart points={data.tape.map((p) => ({ x: p.recorded_at, y: lengthOut(p.value, units) }))} />}
            {[...data.tape].reverse().slice(0, 20).map((m, i) => (
              <Pressable key={m.id} onLongPress={() => del(m)}
                style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8, borderTopWidth: i ? 1 : 0, borderColor: c.border }}>
                <T v="muted">{new Date(m.recorded_at).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })}</T>
                <T v="h3">{`${round(lengthOut(m.value, units), 1)} ${units.length}`}</T>
              </Pressable>
            ))}
            <T v="small">Hold an entry to delete it.</T>
          </CardSection>
        )}
        <CardSection title="Custom measurement" icon="add-circle-outline">
          <Row>
            <Input placeholder="Name, e.g. Calf" value={custom} onChangeText={setCustom} />
            <Btn small kind="secondary" title="Add" onPress={() => { if (custom.trim()) { setTapeType(`custom:${custom.trim()}`); setCustom(''); } }} />
          </Row>
        </CardSection>
      </>)}

      {tab === 'comp' && (<>
        <Card>
          <Row style={{ flexWrap: 'wrap', rowGap: 12 }}>
            <Stat label="Body fat" value={data.bf != null ? `${data.bf}%` : '—'} sub="manual entry" />
            <Stat label="Resting HR" value={data.rhr != null ? `${data.rhr} bpm` : '—'} sub="manual entry" color={c.danger} />
          </Row>
          <Row style={{ flexWrap: 'wrap', rowGap: 12 }}>
            <Stat label="Sleep" value={data.sleep != null ? `${data.sleep} h` : '—'} sub="manual entry" color={c.protein} />
            <Stat label="BMI" value={bmi ? bmi.toFixed(1) : '—'} sub={profile.heightCm ? 'calculated, not measured' : 'set height in Settings'} />
          </Row>
        </Card>
        <CardSection title="Log a reading" icon="create-outline">
          {(['body_fat', 'resting_hr', 'sleep_h'] as const).map((t) => (
            <CompRow key={t} type={t} onSave={(v) => save(t, v)} />
          ))}
        </CardSection>
      </>)}

      {tab === 'photos' && (<>
        <CardSection title="Add a photo" icon="camera-outline">
          <Row gap={8}>{(['front', 'side', 'back'] as const).map((p) => <Btn key={p} small kind="secondary" icon="camera-outline" title={p[0].toUpperCase() + p.slice(1)} onPress={() => pickPhoto(p)} style={{ flex: 1 }} />)}</Row>
          <T v="small">Tap two photos to compare.</T>
        </CardSection>
        {data.photos.length === 0 && (
          <EmptyState icon={<Icon name="images-outline" size={36} color={c.accent} />} title="No progress photos yet"
            description="Same light, same pose, every 2–4 weeks. Photos show changes the scale misses." />
        )}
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
                accessibilityLabel={`${p.pose} photo, ${new Date(p.recorded_at).toLocaleDateString()}. Tap to compare, hold to delete`}
                onLongPress={() => Alert.alert('Delete photo?', undefined, [{ text: 'Cancel' }, { text: 'Delete', style: 'destructive', onPress: () => deletePhoto(p).then(reload) }])}>
                <Image source={{ uri: photoUri(p) }} style={{ width: '100%', aspectRatio: 3 / 4, borderRadius: 8, borderWidth: on ? 3 : 0, borderColor: c.accent }} />
                <T v="small">{new Date(p.recorded_at).toLocaleDateString([], { day: 'numeric', month: 'short' })} · {p.pose}</T>
              </Pressable>
            );
          })}
        </View>
      </>)}
    </FormScreen>
  );
}

function CompRow({ type, onSave }: { type: string; onSave: (v: string) => Promise<void> }) {
  const [v, setV] = useState('');
  const unit = { body_fat: '%', resting_hr: 'bpm', sleep_h: 'h' }[type];
  return (
    <Row>
      <Input placeholder={labelOf(type)} suffixText={unit} keyboardType="decimal-pad" value={v} onChangeText={setV} selectTextOnFocus />
      <Btn small title="Log" icon="add" onPress={() => onSave(v).then(() => setV(''))} />
    </Row>
  );
}
