import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { type Food, type Meal, getFood, logFood, macrosFor } from '@/database/repositories/nutrition';
import { useColors } from '@/components/theme';
import { Btn, Card, Press, Row, T } from '@/components/ui';
import { FormScreen } from '@/features/fitness/FormScreen';
import { haptic } from '@/components/motion';

// whole egg ~50 g, white of a large egg ~33 g (USDA)
const KINDS = [
  { key: 'whole', id: 'food_egg_whole_boiled', g: 50, label: 'Whole eggs (with yolk)' },
  { key: 'white', id: 'food_egg_white_raw', g: 33, label: 'Egg whites only (yolk removed)' },
] as const;

/** Boiled eggs as whole + whites: the yolk carries almost all the fat. */
export default function Eggs() {
  const c = useColors();
  const { meal, day } = useLocalSearchParams<{ meal?: Meal; day?: string }>();
  const [n, setN] = useState({ whole: 2, white: 0 });
  const [foods, setFoods] = useState<Record<string, Food>>({});

  useEffect(() => {
    Promise.all(KINDS.map((k) => getFood(k.id))).then((fs) => setFoods(Object.fromEntries(fs.filter(Boolean).map((f) => [f!.id, f!]))));
  }, []);

  const tot = { kcal: 0, protein: 0, carbs: 0, fat: 0, sat: 0 };
  for (const k of KINDS) {
    const f = foods[k.id];
    if (!f) continue;
    const g = n[k.key] * k.g, m = macrosFor(f, g);
    tot.kcal += m.kcal; tot.protein += m.protein; tot.carbs += m.carbs; tot.fat += m.fat; tot.sat += ((f.sat_fat ?? 0) * g) / 100;
  }

  async function log() {
    if (!meal || !day) return;
    for (const k of KINDS) if (n[k.key] > 0) await logFood(k.id, meal, n[k.key] * k.g, day);
    haptic.success();
    router.dismissTo('/nutrition');
  }

  return (
    <FormScreen footer={meal && day ? (
      <View style={{ flex: 1 }}>
        <Btn title={`Add ${n.whole + n.white} egg${n.whole + n.white === 1 ? '' : 's'} · ${Math.round(tot.kcal)} kcal`} icon="checkmark" disabled={n.whole + n.white === 0} onPress={log} />
      </View>
    ) : undefined}>
      <Card style={{ gap: 14 }}>
        {KINDS.map((k) => (
          <Row key={k.key} style={{ justifyContent: 'space-between' }}>
            <T style={{ flex: 1 }}>{k.label}</T>
            <Row gap={14}>
              <Press haptics={false} scaleTo={0.85} hitSlop={8} accessibilityLabel={`Fewer ${k.key}`} onPress={() => { haptic.select(); setN({ ...n, [k.key]: Math.max(0, n[k.key] - 1) }); }}>
                <Ionicons name="remove-circle-outline" size={30} color={c.muted} />
              </Press>
              <T v="h2" style={{ minWidth: 28, textAlign: 'center' }}>{`${n[k.key]}`}</T>
              <Press haptics={false} scaleTo={0.85} hitSlop={8} accessibilityLabel={`More ${k.key}`} onPress={() => { haptic.select(); setN({ ...n, [k.key]: n[k.key] + 1 }); }}>
                <Ionicons name="add-circle" size={30} color={c.accent} />
              </Press>
            </Row>
          </Row>
        ))}
        <T v="small">Each yolk ≈ 5 g fat (1.6 g saturated) · each white ≈ 3.6 g protein, 0 fat</T>
      </Card>

      <Card accent>
        <T v="small">THESE EGGS</T>
        <Row style={{ justifyContent: 'space-between' }}>
          <View><T v="big" color={c.protein}>{Math.round(tot.protein)} g</T><T v="small">protein</T></View>
          <View><T v="h2">{Math.round(tot.kcal)}</T><T v="small">kcal</T></View>
          <View><T v="h2" color={c.carbs}>{Math.round(tot.carbs)} g</T><T v="small">carbs</T></View>
          <View><T v="h2" color={c.fat}>{tot.fat.toFixed(1)} g</T><T v="small">{`fat · ${tot.sat.toFixed(1)} sat`}</T></View>
        </Row>
      </Card>
    </FormScreen>
  );
}
