import { useEffect, useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { Alert } from '@/components/Dialog';
import { router, useLocalSearchParams } from 'expo-router';
import { type Food, type Meal, addCustomFood, logFood, macrosFor, searchFoods, sumMacros } from '@/database/repositories/nutrition';
import { MICROS, type MicroKey } from '@/features/nutrition/micros';
import { useColors } from '@/components/theme';
import { Btn, Card, CardSection, Icon, Input, Row, T, Info } from '@/components/ui';
import { FormScreen } from '@/features/fitness/FormScreen';
import { num } from '@/utils/units';
import { haptic } from '@/components/motion';

type Line = { food: Food; grams: string };

/**
 * Home recipe: build a dish from ingredients you already have in FitOS (e.g. rajma, onion, ghee),
 * then split it into servings. Saved as your own food, so next time it's one tap.
 */
export default function RecipeBuilder() {
  const c = useColors();
  const { meal, day } = useLocalSearchParams<{ meal?: Meal; day?: string }>();
  const [name, setName] = useState('');
  const [servings, setServings] = useState('4');
  const [cooked, setCooked] = useState(''); // optional: weight of the finished dish
  const [lines, setLines] = useState<Line[]>([]);
  const [q, setQ] = useState('');
  const [results, setResults] = useState<Food[]>([]);

  useEffect(() => {
    let live = true;
    // 150 ms debounce; `live` drops answers to older queries
    const t = setTimeout(() => { if (q.trim().length >= 2) searchFoods(q, 8).then((r) => live && setResults(r)); else setResults([]); }, 150);
    return () => { live = false; clearTimeout(t); };
  }, [q]);

  const items = lines.map((l) => ({ ...l, g: num(l.grams) ?? 0 }));
  const totalG = items.reduce((s, l) => s + l.g, 0);
  const tot = sumMacros(items.map((l) => macrosFor(l.food, l.g)));
  const nServ = Math.max(1, Math.round(num(servings) ?? 1));
  // cooking changes weight (chicken loses water, rice/dal gain it). If the finished dish was weighed,
  // nutrition per gram is based on that, so "180 g of the cooked dish" logs correctly.
  const dishG = num(cooked) && num(cooked)! > 0 ? num(cooked)! : totalG;
  const per = { kcal: tot.kcal / nServ, protein: tot.protein / nServ, carbs: tot.carbs / nServ, fat: tot.fat / nServ };

  async function save(logToo: boolean) {
    if (!name.trim()) return haptic.error(), Alert.alert('Name your dish', 'e.g. Mom\'s rajma');
    if (!items.length || totalG <= 0) return haptic.error(), Alert.alert('Add ingredients', 'Search and add what went into the dish, with grams.');
    const k = 100 / dishG; // stored per 100 g of the finished dish
    // a micronutrient is only known if every ingredient has it; otherwise it stays unknown (never 0)
    const micro = Object.fromEntries(MICROS.map((m) => {
      const known = items.every((l) => l.food[m.k] != null);
      return [m.k, known ? items.reduce((s, l) => s + ((l.food[m.k] as number) * l.g) / 100, 0) * k : null];
    })) as Partial<Record<MicroKey, number | null>>;
    const id = await addCustomFood({
      name: name.trim(), serving_name: '1 serving', serving_g: dishG / nServ,
      kcal: tot.kcal * k, protein: tot.protein * k, carbs: tot.carbs * k, fat: tot.fat * k, fibre: tot.fibre * k, ...micro,
      source: `Home recipe: ${items.map((l) => `${Math.round(l.g)} g ${l.food.name}`).join(', ')}`,
    });
    if (logToo && meal && day) { await logFood(id, meal, dishG / nServ, day); haptic.success(); router.dismissTo('/nutrition'); return; }
    haptic.success();
    if (router.canGoBack()) router.back(); else router.replace('/nutrition');
  }

  return (
    <FormScreen footer={
      <View style={{ flex: 1 }}>
        {meal && day
          ? <Btn title={`Save & log 1 serving${items.length ? ` · ${Math.round(per.kcal)} kcal` : ''}`} icon="checkmark" onPress={() => save(true)} />
          : <Btn title="Save recipe" icon="bookmark-outline" onPress={() => save(false)} />}
      </View>
    }>
      <Card>
        <Input label="Dish name" value={name} onChangeText={setName} placeholder="e.g. Mom's rajma, egg bhurji" />
        <Row>
          <Input label="Servings" keyboardType="number-pad" value={servings} onChangeText={setServings} />
          <Input label="Cooked weight" suffixText="g" keyboardType="decimal-pad" value={cooked} onChangeText={setCooked} placeholder="optional" />
        </Row>
        <T v="small">Optional: weigh the cooked dish to log it by grams later.</T>
      </Card>

      <CardSection title="Ingredients" icon="basket-outline" color={c.carbs} right={<Row gap={6}><T v="small">{Math.round(totalG)} g total</T><Info title="Ingredients" text={'Use raw weights: raw chicken, dry dal, oil measured. Spices and salt can be skipped (almost no calories). Missing an ingredient? Add it via "From label" first.'} /></Row>}>
        {lines.map((l, i) => (
          <Row key={`${l.food.id}-${i}`} style={{ paddingVertical: 4 }}>
            <View style={{ flex: 1 }}>
              <T numberOfLines={1}>{l.food.name}</T>
              <T v="small">{Math.round(macrosFor(l.food, num(l.grams) ?? 0).kcal)} kcal</T>
            </View>
            <TextInput value={l.grams} onChangeText={(g) => setLines(lines.map((x, j) => (j === i ? { ...x, grams: g } : x)))} keyboardType="decimal-pad" selectTextOnFocus
              style={{ width: 70, backgroundColor: c.surface2, color: c.text, borderRadius: 8, padding: 8, textAlign: 'center', borderWidth: 1, borderColor: c.border }} />
            <T v="small">g</T>
            <Pressable hitSlop={12} accessibilityLabel={`Remove ${l.food.name}`} onPress={() => { haptic.tap(); setLines(lines.filter((_, j) => j !== i)); }}><Icon name="close" color={c.muted} /></Pressable>
          </Row>
        ))}
        <Input placeholder="Search to add an ingredient (rajma, onion, ghee…)" value={q} onChangeText={setQ} />
        {results.map((f) => (
          <Pressable key={f.id} onPress={() => { haptic.tap(); setLines([...lines, { food: f, grams: `${Math.round(f.serving_g)}` }]); setQ(''); }}
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8, opacity: pressed ? 0.6 : 1 })}>
            <Icon name="add-circle" color={c.accent} size={20} />
            <T style={{ flex: 1 }} numberOfLines={1}>{f.name}</T>
            <T v="small">{Math.round(f.kcal)} kcal/100g</T>
          </Pressable>
        ))}
      </CardSection>

      {items.length > 0 && (
        <Card accent>
          <T v="small">PER SERVING (1 of {nServ}{dishG !== totalG ? ` · ${Math.round(dishG / nServ)} g cooked` : ''})</T>
          <Row style={{ justifyContent: 'space-between' }}>
            <View><T v="big">{Math.round(per.kcal)}</T><T v="small">kcal</T></View>
            <View><T v="h2" color={c.protein}>{Math.round(per.protein)} g</T><T v="small">protein</T></View>
            <View><T v="h2" color={c.carbs}>{Math.round(per.carbs)} g</T><T v="small">carbs</T></View>
            <View><T v="h2" color={c.fat}>{Math.round(per.fat)} g</T><T v="small">fat</T></View>
          </Row>
        </Card>
      )}

      {meal && day && <Btn title="Save recipe only" icon="bookmark-outline" kind="secondary" onPress={() => save(false)} />}
    </FormScreen>
  );
}
