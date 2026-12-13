import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Alert } from '@/components/Dialog';
import { router, useLocalSearchParams } from 'expo-router';
import { db } from '@/database/db';
import { type Food, type Meal, addCustomFood, getFood, logFood, macrosFor } from '@/database/repositories/nutrition';
import { useColors } from '@/components/theme';
import { Btn, Card, Row, Segmented, T } from '@/components/ui';
import { FormScreen } from '@/features/fitness/FormScreen';
import { haptic } from '@/components/motion';
import { Input } from '@/components/nm/input';
import { Tag } from '@/components/nm/tag';
import { num } from '@/utils/units';

// typical label values per 30 g scoop; the user overwrites them from their own tub
const TYPES = {
  whey: { label: 'Whey', p: 24, c: 3, f: 1.5, kcal: 120 },
  isolate: { label: 'Whey isolate', p: 27, c: 1, f: 0.5, kcal: 112 },
  yeast: { label: 'Yeast protein', p: 24, c: 2, f: 1.5, kcal: 115 },
  plant: { label: 'Plant / pea', p: 23, c: 2, f: 2, kcal: 115 },
  casein: { label: 'Casein', p: 24, c: 3, f: 0.5, kcal: 112 },
} as const;
type Kind = keyof typeof TYPES;
const MILKS = {
  none: { label: 'Water', id: null },
  skim: { label: 'Skim milk', id: 'food_milk_skim' },
  toned: { label: 'Toned milk', id: 'food_milk_whole' },
  full: { label: 'Full cream', id: 'food_milk_full_cream_buffalo_6_7_fat' },
} as const;
type Milk = keyof typeof MILKS;

export default function ProteinShake() {
  const c = useColors();
  const { meal, day } = useLocalSearchParams<{ meal?: Meal; day?: string }>();
  const [kind, setKind] = useState<Kind>('whey');
  const [scoopG, setScoopG] = useState('30');
  const [p, setP] = useState(`${TYPES.whey.p}`);
  const [kcal, setKcal] = useState(`${TYPES.whey.kcal}`);
  const [carbs, setCarbs] = useState(`${TYPES.whey.c}`);
  const [fat, setFat] = useState(`${TYPES.whey.f}`);
  const [scoops, setScoops] = useState('1');
  const [milk, setMilk] = useState<Milk>('none');
  const [milkMl, setMilkMl] = useState('250');
  const [milks, setMilks] = useState<Record<string, Food>>({});

  useEffect(() => {
    Promise.all(Object.values(MILKS).map((m) => m.id).filter(Boolean).map((id) => getFood(id!)))
      .then((fs) => setMilks(Object.fromEntries(fs.filter(Boolean).map((f) => [f!.id, f!]))));
  }, []);

  const choose = (k: Kind) => {
    const t = TYPES[k];
    setKind(k); setP(`${t.p}`); setKcal(`${t.kcal}`); setCarbs(`${t.c}`); setFat(`${t.f}`); setScoopG('30');
  };

  const n = num(scoops) ?? 0;
  const sg = num(scoopG) ?? 0;
  const powder = { kcal: (num(kcal) ?? 0) * n, protein: (num(p) ?? 0) * n, carbs: (num(carbs) ?? 0) * n, fat: (num(fat) ?? 0) * n };
  const mMl = milk === 'none' ? 0 : num(milkMl) ?? 0;
  const mf = MILKS[milk].id ? milks[MILKS[milk].id!] : null;
  const mm = mf && mMl ? macrosFor(mf, mMl) : { kcal: 0, protein: 0, carbs: 0, fat: 0, fibre: 0 };
  const tot = { kcal: powder.kcal + mm.kcal, protein: powder.protein + mm.protein, carbs: powder.carbs + mm.carbs, fat: powder.fat + mm.fat };
  const shakeG = sg * n + mMl;

  async function log() {
    if (!meal || !day) return;
    if (sg <= 0 || n <= 0 || (num(p) ?? 0) <= 0) return haptic.error(), Alert.alert('Check the label', 'Enter scoop size, protein per scoop and number of scoops.');
    const name = `${TYPES[kind].label} shake · ${n} × ${sg} g scoop (${num(p)} g protein each)${mMl ? ` · ${mMl} ml ${MILKS[milk].label.toLowerCase()}` : ' · water'}`;
    const k = 100 / shakeG;
    const existing = await db.getFirstAsync<{ id: string }>('SELECT id FROM foods WHERE is_custom = 1 AND name = ?', name);
    if (existing) {
      // same shake name: refresh values in case the label numbers were edited
      await db.runAsync('UPDATE foods SET serving_g = ?, kcal = ?, protein = ?, carbs = ?, fat = ?, updated_at = ? WHERE id = ?',
        shakeG, tot.kcal * k, tot.protein * k, tot.carbs * k, tot.fat * k, Date.now(), existing.id);
    }
    const id = existing?.id ?? await addCustomFood({
      name, serving_name: '1 shake', serving_g: shakeG,
      kcal: tot.kcal * k, protein: tot.protein * k, carbs: tot.carbs * k, fat: tot.fat * k, fibre: 0,
      source: `Protein shake builder: ${n} × ${sg} g ${TYPES[kind].label} (label: ${num(kcal)} kcal, ${num(p)} g P per scoop)${mMl ? ` + ${mMl} ml ${mf?.name}` : ''}`,
    });
    await logFood(id, meal, shakeG, day);
    haptic.success();
    router.dismissTo('/nutrition');
  }

  return (
    <FormScreen footer={meal && day ? (
      <View style={{ flex: 1 }}><Btn title={`Log shake · ${Math.round(tot.protein)} g protein`} icon="checkmark" onPress={log} /></View>
    ) : undefined}>
      <Card>
        <T v="small">PROTEIN TYPE</T>
        <Row gap={6} style={{ flexWrap: 'wrap' }}>
          {(Object.keys(TYPES) as Kind[]).map((k) => <Tag key={k} label={TYPES[k].label} selected={kind === k} onPress={() => { haptic.select(); choose(k); }} />)}
        </Row>
      </Card>
      <Card>
        <T v="small">FROM YOUR TUB'S LABEL · PER SCOOP</T>
        <Row gap={8}>
          <View style={{ flex: 1 }}><Input label="Scoop size" suffixText="g" keyboardType="decimal-pad" value={scoopG} onChangeText={setScoopG} selectTextOnFocus /></View>
          <View style={{ flex: 1 }}><Input label="Protein" suffixText="g" keyboardType="decimal-pad" value={p} onChangeText={setP} selectTextOnFocus /></View>
        </Row>
        <Row gap={8}>
          <View style={{ flex: 1 }}><Input label="Calories" suffixText="kcal" keyboardType="decimal-pad" value={kcal} onChangeText={setKcal} selectTextOnFocus /></View>
          <View style={{ flex: 1 }}><Input label="Carbs" suffixText="g" keyboardType="decimal-pad" value={carbs} onChangeText={setCarbs} selectTextOnFocus /></View>
          <View style={{ flex: 1 }}><Input label="Fat" suffixText="g" keyboardType="decimal-pad" value={fat} onChangeText={setFat} selectTextOnFocus /></View>
        </Row>
        <T v="small">Pre-filled with typical {TYPES[kind].label.toLowerCase()} values; change them to match your label.</T>
      </Card>
      <Card>
        <T v="small">SCOOPS</T>
        <Row gap={6} style={{ flexWrap: 'wrap' }}>
          {['0.5', '1', '1.5', '2', '3'].map((s) => <Tag key={s} label={s === '0.5' ? '½' : s} selected={scoops === s} onPress={() => { haptic.select(); setScoops(s); }} />)}
        </Row>
        <T v="small">MIXED WITH</T>
        <Segmented value={milk} onChange={(k) => { haptic.select(); setMilk(k); }} options={(Object.keys(MILKS) as Milk[]).map((k) => ({ key: k, label: MILKS[k].label }))} />
        {milk !== 'none' && (
          <Row gap={6} style={{ flexWrap: 'wrap' }}>
            {['150', '200', '250', '300', '400'].map((m) => <Tag key={m} label={`${m} ml`} selected={milkMl === m} onPress={() => { haptic.select(); setMilkMl(m); }} />)}
          </Row>
        )}
        {milk === 'none' && <T v="small">Water adds nothing, so it isn't counted.</T>}
      </Card>

      <Card accent>
        <T v="small">THIS SHAKE</T>
        <Row style={{ justifyContent: 'space-between' }}>
          <View><T v="big" color={c.protein}>{Math.round(tot.protein)} g</T><T v="small">protein</T></View>
          <View><T v="h2">{Math.round(tot.kcal)}</T><T v="small">kcal</T></View>
          <View><T v="h2" color={c.carbs}>{Math.round(tot.carbs)} g</T><T v="small">carbs</T></View>
          <View><T v="h2" color={c.fat}>{Math.round(tot.fat)} g</T><T v="small">fat</T></View>
        </Row>
        {mMl > 0 && <T v="small">{`Milk adds ${Math.round(mm.protein)} g protein and ${Math.round(mm.kcal)} kcal.`}</T>}
      </Card>
      <T v="small">Saved to My foods, so next time it's one tap from Recent.</T>
    </FormScreen>
  );
}
