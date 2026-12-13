import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Alert } from '@/components/Dialog';
import { MICROS, type MicroKey } from '@/features/nutrition/micros';
import { router, useLocalSearchParams } from 'expo-router';
import { type Meal, addCustomFood, getFood, logFood } from '@/database/repositories/nutrition';
import { Btn, Card, Input, Row, Segmented, T } from '@/components/ui';
import { FormScreen } from '@/features/fitness/FormScreen';
import { num } from '@/utils/units';
import { haptic } from '@/components/motion';

export default function CustomFood() {
  const { from, quick, meal, day } = useLocalSearchParams<{ from?: string; quick?: string; meal?: Meal; day?: string }>();
  const isQuick = quick === '1';
  const [f, setF] = useState({ name: '', serving_name: '1 serving', serving_g: '100', kcal: '', protein: '', carbs: '', fat: '', fibre: '', source: '' });
  const [basis, setBasis] = useState<'serving' | '100g'>('serving');
  const set = (k: keyof typeof f) => (v: string) => setF({ ...f, [k]: v });
  const [showMicros, setShowMicros] = useState(false);
  const [micros, setMicros] = useState<Partial<Record<MicroKey, string>>>({});

  // "Customize": start from an existing food, saved as a NEW custom food. The original (e.g. USDA) is never changed.
  useEffect(() => {
    if (!from) return;
    getFood(from).then((src) => {
      if (!src) return;
      const s = (n: number | null | undefined) => (n == null ? '' : `${Math.round(n * 100) / 100}`);
      setBasis('100g');
      setF({
        name: `${src.name} (my version)`, serving_name: src.serving_name, serving_g: `${src.serving_g}`,
        kcal: s(src.kcal), protein: s(src.protein), carbs: s(src.carbs), fat: s(src.fat), fibre: s(src.fibre), source: `Based on ${src.source}`,
      });
      setMicros(Object.fromEntries(MICROS.map((m) => [m.k, s(src[m.k] as number | null)])));
      setShowMicros(true);
    });
  }, [from]);

  async function save() {
    const sg = num(f.serving_g);
    // quick add: only calories are required; unknown macros count as 0
    const vals = isQuick
      ? { kcal: num(f.kcal), protein: num(f.protein) ?? 0, carbs: num(f.carbs) ?? 0, fat: num(f.fat) ?? 0, fibre: num(f.fibre) ?? 0 }
      : { kcal: num(f.kcal), protein: num(f.protein), carbs: num(f.carbs), fat: num(f.fat), fibre: num(f.fibre) ?? 0 };
    if (isQuick && (vals.kcal == null || vals.kcal <= 0)) return haptic.error(), Alert.alert('Enter calories', 'A rough estimate is fine.');
    if (!isQuick && (!f.name.trim() || !sg || sg <= 0 || vals.kcal == null || vals.protein == null || vals.carbs == null || vals.fat == null)) {
      haptic.error();
      return Alert.alert('Missing values', 'Name, serving grams, kcal, protein, carbs and fat are required.');
    }
    // validated above
    const S = sg as number;
    const V = vals as { kcal: number; protein: number; carbs: number; fat: number; fibre: number };
    const k = basis === 'serving' ? 100 / S : 1; // stored per 100 g
    const id = await addCustomFood({
      name: f.name.trim() || 'Quick add', serving_name: f.serving_name || `${S} g`, serving_g: S,
      kcal: V.kcal * k, protein: V.protein * k, carbs: V.carbs * k, fat: V.fat * k, fibre: V.fibre * k,
      ...Object.fromEntries(MICROS.map((m) => {
        const v = num(micros[m.k] ?? '');
        return [m.k, v == null ? null : v * k]; // blank stays unknown, not zero
      })),
      source: isQuick ? 'Quick add (estimate)' : f.source.trim() || 'Custom entry',
    });
    if (isQuick && meal && day) {
      await logFood(id, meal, S, day);
      haptic.success();
      router.dismissTo('/nutrition');
      return;
    }
    haptic.success();
    if (router.canGoBack()) router.back(); else router.replace('/nutrition');
  }

  if (isQuick) {
    return (
      <FormScreen footer={<View style={{ flex: 1 }}><Btn title={`Log it${num(f.kcal) ? ` · ${Math.round(num(f.kcal)!)} kcal` : ''}`} icon="checkmark" onPress={save} /></View>}>
        <Card>
          <T v="h2">Quick add to {meal}</T>
          <T v="small">A rough estimate beats not logging.</T>
          <Input label="What was it? (optional)" value={f.name} onChangeText={set('name')} placeholder="e.g. Thali at office" />
          <Input label="Calories (kcal)" keyboardType="decimal-pad" value={f.kcal} onChangeText={set('kcal')} placeholder="e.g. 650" />
          <Row>
            <Input label="Protein g" keyboardType="decimal-pad" value={f.protein} onChangeText={set('protein')} placeholder="optional" />
            <Input label="Carbs g" keyboardType="decimal-pad" value={f.carbs} onChangeText={set('carbs')} placeholder="optional" />
            <Input label="Fat g" keyboardType="decimal-pad" value={f.fat} onChangeText={set('fat')} placeholder="optional" />
          </Row>
        </Card>
      </FormScreen>
    );
  }

  return (
    <FormScreen footer={<View style={{ flex: 1 }}><Btn title="Save food" icon="checkmark" onPress={save} /></View>}>
      <Input label="Name" value={f.name} onChangeText={set('name')} placeholder="e.g. Mom's rajma, Amul protein lassi" />
      <Row>
        <Input label="Serving name" value={f.serving_name} onChangeText={set('serving_name')} />
        <Input label="Serving (g or ml)" keyboardType="decimal-pad" value={f.serving_g} onChangeText={set('serving_g')} />
      </Row>
      <Segmented value={basis} onChange={(k) => { haptic.select(); setBasis(k); }} options={[{ key: 'serving', label: 'Values per serving' }, { key: '100g', label: 'Values per 100 g' }]} />
      <Row>
        <Input label="kcal" keyboardType="decimal-pad" value={f.kcal} onChangeText={set('kcal')} />
        <Input label="Protein g" keyboardType="decimal-pad" value={f.protein} onChangeText={set('protein')} />
      </Row>
      <Row>
        <Input label="Carbs g" keyboardType="decimal-pad" value={f.carbs} onChangeText={set('carbs')} />
        <Input label="Fat g" keyboardType="decimal-pad" value={f.fat} onChangeText={set('fat')} />
        <Input label="Fibre g" keyboardType="decimal-pad" value={f.fibre} onChangeText={set('fibre')} />
      </Row>
      <Btn small kind="ghost" icon={showMicros ? 'chevron-up' : 'chevron-down'} title="Micronutrients (optional)" onPress={() => setShowMicros(!showMicros)} />
      {showMicros && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {MICROS.map((m) => (
            <View key={m.k} style={{ width: '48%' }}>
              <Input label={`${m.label} ${m.unit}`} keyboardType="decimal-pad" value={micros[m.k] ?? ''} onChangeText={(v) => setMicros({ ...micros, [m.k]: v })} />
            </View>
          ))}
        </View>
      )}
      <Input label="Source" value={f.source} onChangeText={set('source')} placeholder="Package label, recipe, IFCT…" />
    </FormScreen>
  );
}
