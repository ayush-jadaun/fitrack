import { useState } from 'react';
import { Alert, View } from 'react-native';
import { MICROS, type MicroKey } from '@/features/nutrition/micros';
import { router } from 'expo-router';
import { addCustomFood } from '@/database/repositories/nutrition';
import { Btn, Input, Row, Screen, Segmented, T } from '@/components/ui';
import { num } from '@/utils/units';

export default function CustomFood() {
  const [f, setF] = useState({ name: '', serving_name: '1 serving', serving_g: '100', kcal: '', protein: '', carbs: '', fat: '', fibre: '', source: '' });
  const [basis, setBasis] = useState<'serving' | '100g'>('serving');
  const set = (k: keyof typeof f) => (v: string) => setF({ ...f, [k]: v });
  const [showMicros, setShowMicros] = useState(false);
  const [micros, setMicros] = useState<Partial<Record<MicroKey, string>>>({});

  async function save() {
    const sg = num(f.serving_g);
    const vals = { kcal: num(f.kcal), protein: num(f.protein), carbs: num(f.carbs), fat: num(f.fat), fibre: num(f.fibre) ?? 0 };
    if (!f.name.trim() || !sg || sg <= 0 || vals.kcal == null || vals.protein == null || vals.carbs == null || vals.fat == null) {
      return Alert.alert('Missing values', 'Name, serving grams, kcal, protein, carbs and fat are required.');
    }
    const k = basis === 'serving' ? 100 / sg : 1; // stored per 100 g
    await addCustomFood({
      name: f.name.trim(), serving_name: f.serving_name || `${sg} g`, serving_g: sg,
      kcal: vals.kcal * k, protein: vals.protein * k, carbs: vals.carbs * k, fat: vals.fat * k, fibre: vals.fibre * k,
      ...Object.fromEntries(MICROS.map((m) => {
        const v = num(micros[m.k] ?? '');
        return [m.k, v == null ? null : v * k]; // blank stays unknown, not zero
      })),
      source: f.source.trim() || 'Custom entry',
    });
    router.back();
  }

  return (
    <Screen>
      <Input label="Name" value={f.name} onChangeText={set('name')} placeholder="e.g. Mom's rajma, Amul protein lassi" />
      <Row>
        <Input label="Serving name" value={f.serving_name} onChangeText={set('serving_name')} />
        <Input label="Serving (g or ml)" keyboardType="decimal-pad" value={f.serving_g} onChangeText={set('serving_g')} />
      </Row>
      <Segmented value={basis} onChange={setBasis} options={[{ key: 'serving', label: 'Values per serving' }, { key: '100g', label: 'Values per 100 g' }]} />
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
      <Btn title="Save food" icon="checkmark" onPress={save} />
      <T v="small">Values are stored per 100 g. Recording the source keeps your data traceable.</T>
    </Screen>
  );
}
