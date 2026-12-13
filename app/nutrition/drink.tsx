import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { db, now } from '@/database/db';
import { type Food, type Meal, addCustomFood, getFood, logFood, macrosFor, sumMacros } from '@/database/repositories/nutrition';
import { MICROS, type MicroKey } from '@/features/nutrition/micros';
import { useColors } from '@/components/theme';
import { Btn, Card, Row, Segmented, T, Screen } from '@/components/ui';
import { haptic } from '@/components/motion';

// Built-in foods this builder combines (USDA values; see migrations v1/v4/v6)
const BASES = {
  coffee: { label: 'Coffee', id: 'food_coffee_black_brewed' },
  instant: { label: 'Instant', id: 'food_coffee_instant_powder' },
  tea: { label: 'Tea / chai', id: 'food_tea_black_no_milk' },
} as const;
const MILKS = {
  none: { label: 'No milk', id: null },
  skim: { label: 'Skim', id: 'food_milk_skim' },
  double: { label: 'Double toned', id: 'food_milk_double_toned_1_5_2_fat' },
  toned: { label: 'Toned', id: 'food_milk_whole' },
  full: { label: 'Full cream', id: 'food_milk_full_cream_buffalo_6_7_fat' },
} as const;
const SUGAR_ID = 'food_sugar';
const TSP_SUGAR_G = 4;
const INSTANT_POWDER_G = 2; // per cup

type Base = keyof typeof BASES;
type Milk = keyof typeof MILKS;

/** Labelled segmented picker (module level, so it isn't re-created on every render). */
function Pick<K extends string>({ title, value, onChange, options }: { title: string; value: K; onChange: (k: K) => void; options: { key: K; label: string }[] }) {
  return (
    <View style={{ gap: 6 }}>
      <T v="small">{title}</T>
      <Segmented value={value} onChange={(k) => { haptic.select(); onChange(k); }} options={options} />
    </View>
  );
}

export default function DrinkBuilder() {
  const c = useColors();
  const { meal, day } = useLocalSearchParams<{ meal?: Meal; day?: string }>();
  const [base, setBase] = useState<Base>('coffee');
  const [water, setWater] = useState('100'); // brewed coffee / tea decoction, or water for instant
  const [milk, setMilk] = useState<Milk>('toned');
  const [milkMl, setMilkMl] = useState('60');
  const [sweet, setSweet] = useState<'none' | 'sugar' | 'zero'>('sugar');
  const [tsp, setTsp] = useState('1');
  const [cups, setCups] = useState('1');
  const [foods, setFoods] = useState<Record<string, Food>>({});

  useEffect(() => {
    const ids = [...Object.values(BASES).map((b) => b.id), ...Object.values(MILKS).map((m) => m.id).filter(Boolean), SUGAR_ID] as string[];
    Promise.all(ids.map(getFood)).then((fs) => setFoods(Object.fromEntries(fs.filter(Boolean).map((f) => [f!.id, f!]))));
  }, []);

  // ingredients of ONE cup, in grams (milk ≈ 1 g/ml)
  // you pour milk and water separately; the cup is simply the sum (an all-milk coffee is milk + 0 water)
  const wMl = Number(water);
  const mMl = milk === 'none' ? 0 : Number(milkMl);
  const cupMl = wMl + mMl;
  const parts: { id: string; g: number }[] = [];
  if (base === 'instant') parts.push({ id: BASES.instant.id, g: INSTANT_POWDER_G }); // rest is water (0 kcal)
  else if (wMl > 0) parts.push({ id: BASES[base].id, g: wMl });
  if (mMl > 0) parts.push({ id: MILKS[milk].id!, g: mMl });
  if (sweet === 'sugar') parts.push({ id: SUGAR_ID, g: Number(tsp) * TSP_SUGAR_G });
  const ready = parts.every((p) => foods[p.id]);
  const cupG = cupMl + (sweet === 'sugar' ? Number(tsp) * TSP_SUGAR_G : 0);
  const m = ready ? sumMacros(parts.map((p) => macrosFor(foods[p.id], p.g))) : null;
  const calcium = ready ? parts.reduce((s, p) => s + ((foods[p.id].calcium_mg ?? 0) * p.g) / 100, 0) : 0;
  const n = Number(cups);

  const name = `${BASES[base].label}${mMl ? ` · ${mMl} ml ${MILKS[milk].label.toLowerCase()} milk` : ' · black'}${
    sweet === 'sugar' ? ` · ${tsp} tsp sugar` : sweet === 'zero' ? ' · sweetener' : ''}${wMl !== 100 ? ` · ${wMl} ml water` : ''}`;

  async function log() {
    if (!m || !meal || !day) return;
    // reuse the same saved combination so "my usual coffee" shows up in frequent foods
    const existing = await db.getFirstAsync<{ id: string }>('SELECT id FROM foods WHERE is_custom = 1 AND name = ?', name);
    let id = existing?.id;
    const k = 100 / cupG;
    const micro = Object.fromEntries(MICROS.map((x) => {
      const known = parts.every((p) => foods[p.id][x.k] != null);
      return [x.k, known ? parts.reduce((s, p) => s + ((foods[p.id][x.k] as number) * p.g) / 100, 0) * k : null];
    })) as Partial<Record<MicroKey, number | null>>;
    if (id) {
      // refresh a reused drink so it picks up nutrients added after it was first saved
      await db.runAsync(
        `UPDATE foods SET ${MICROS.map((x) => `${x.k} = ?`).join(', ')}, updated_at = ? WHERE id = ?`,
        ...MICROS.map((x) => micro[x.k] ?? null), now(), id,
      );
    } else {
      id = await addCustomFood({
        name, serving_name: '1 cup', serving_g: cupG,
        kcal: m.kcal * k, protein: m.protein * k, carbs: m.carbs * k, fat: m.fat * k, fibre: m.fibre * k, ...micro,
        source: `Drink builder: ${parts.map((p) => `${p.g} g ${foods[p.id].name}`).join(' + ')}`,
      });
    }
    await logFood(id, meal, cupG * n, day);
    haptic.success();
    router.dismissTo('/nutrition');
  }

  return (
    <Screen footer={meal && day ? (
      <View style={{ flex: 1 }}>
        <Btn title={`Log ${cups} cup${cups === '1' ? '' : 's'}${m ? ` · ${Math.round(m.kcal * n)} kcal` : ''}`} icon="cafe" onPress={log} disabled={!m || cupG <= 0} />
      </View>
    ) : undefined}>
      <Card>
        <Pick title="DRINK" value={base} onChange={setBase} options={(Object.keys(BASES) as Base[]).map((k) => ({ key: k, label: BASES[k].label }))} />
      </Card>
      <Card>
        <Pick title="MILK" value={milk} onChange={setMilk} options={(['none', 'skim', 'double', 'toned', 'full'] as Milk[]).map((k) => ({ key: k, label: MILKS[k].label.replace('Double toned', 'Dbl toned') }))} />
        {milk !== 'none' && <Pick title="MILK (ML)" value={milkMl} onChange={setMilkMl} options={['30', '60', '100', '150', '200', '250'].map((k) => ({ key: k, label: k }))} />}
        <Pick title={base === 'tea' ? 'WATER / TEA DECOCTION (ML)' : base === 'coffee' ? 'BREWED COFFEE / DECOCTION (ML)' : 'WATER (ML)'} value={water} onChange={setWater}
          options={['0', '30', '60', '100', '150'].map((k) => ({ key: k, label: k }))} />
        <T v="small">Cup ≈ {cupMl} ml{mMl && !wMl ? ' · all milk' : ''}. Water and black coffee/tea add almost no calories; the milk is what counts.</T>
      </Card>
      <Card>
        <Pick title="SWEETENER" value={sweet} onChange={setSweet} options={[{ key: 'none', label: 'None' }, { key: 'sugar', label: 'Sugar' }, { key: 'zero', label: 'Zero-cal' }]} />
        {sweet === 'sugar' && <Pick title="TEASPOONS OF SUGAR" value={tsp} onChange={setTsp} options={['0.5', '1', '2', '3'].map((k) => ({ key: k, label: k === '0.5' ? '½' : k }))} />}
        {sweet === 'zero' && <T v="small">Counted as 0 kcal.</T>}
      </Card>

      {m && (
        <Card accent>
          <T v="small">PER CUP</T>
          <Row style={{ justifyContent: 'space-between' }}>
            <View><T v="big">{Math.round(m.kcal)}</T><T v="small">kcal</T></View>
            <View><T v="h2" color={c.protein}>{m.protein.toFixed(1)} g</T><T v="small">protein</T></View>
            <View><T v="h2" color={c.carbs}>{m.carbs.toFixed(1)} g</T><T v="small">carbs</T></View>
            <View><T v="h2" color={c.fat}>{m.fat.toFixed(1)} g</T><T v="small">fat</T></View>
          </Row>
          <T v="small">Calcium {Math.round(calcium)} mg · milk and sugar count toward your micros too</T>
        </Card>
      )}

      <Pick title="HOW MANY CUPS" value={cups} onChange={setCups} options={['1', '2', '3'].map((k) => ({ key: k, label: k }))} />
    </Screen>
  );
}
