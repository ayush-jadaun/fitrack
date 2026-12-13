import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, ScrollView, View } from 'react-native';
import { Alert } from '@/components/Dialog';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  type Food, type Meal, type Template, deleteTemplate, frequentFoods, listTemplates, logFood, logTemplate, macrosFor, myFoods, recentFoods, searchFoods, sumMacros, toggleFavorite,
} from '@/database/repositories/nutrition';
import { useColors, space } from '@/components/theme';
import { haptic } from '@/components/motion';
import { Btn, GLASS_BAR_SPACE, GlassBar, Icon, type IconName, Input, Item, Press, Row, Section, Segmented, T } from '@/components/ui';
import { FormScreen } from '@/features/fitness/FormScreen';
import { Tag } from '@/components/nm/tag';
import { num, round } from '@/utils/units';
import { MICROS } from '@/features/nutrition/micros';
import { frac, portion } from '@/features/nutrition/portion';
import { usePagedSearch } from '@/features/fitness/usePagedSearch';

type Plate = { food: Food; grams: number };
const STEPS = [0.5, 1, 1.5, 2];
const done = () => { if (router.canGoBack()) router.back(); else router.replace('/nutrition'); };

/** One search result / my-food row. Memoised so typing only re-renders the list, not every row. */
const FoodRow = memo(function FoodRow({ f, picked, onAdd, onOpen }: { f: Food; picked: boolean; onAdd: (f: Food) => void; onOpen: (f: Food) => void }) {
  const c = useColors();
  const m = macrosFor(f, f.serving_g);
  return (
    <Press haptics={false} onPress={() => onAdd(f)} onLongPress={() => onOpen(f)}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 11, paddingHorizontal: space.lg }}>
      {f.favorite ? <Icon name="star" size={14} color={c.warn} /> : null}
      <View style={{ flex: 1 }}>
        <T numberOfLines={1}>{f.name}</T>
        <T v="small" numberOfLines={1}>{`${Math.round(m.kcal)} kcal · ${m.protein.toFixed(1)} g P · ${f.serving_name}`}</T>
      </View>
      <Icon name={picked ? 'checkmark-circle' : 'add-circle-outline'} size={24} color={c.accent} />
    </Press>
  );
});

/** Plate line: ½ / 1 / 1½ / 2 serving steppers; tap the name for grams, micros and favourites. */
function PlateLine({ p, onGrams, onRemove, onOpen }: { p: Plate; onGrams: (g: number) => void; onRemove: () => void; onOpen: () => void }) {
  const c = useColors();
  const s = p.food.serving_g ? p.grams / p.food.serving_g : 0;
  return (
    <View style={{ gap: 6, paddingVertical: 8, borderBottomWidth: 1, borderColor: c.border }}>
      <Row gap={8}>
        <Pressable style={{ flex: 1 }} onPress={onOpen}>
          <T numberOfLines={1}>{p.food.name}<T v="muted">{` · ${portion(p.grams, p.food.serving_g, p.food.serving_name)}`}</T></T>
        </Pressable>
        <T v="h3">{`${Math.round(macrosFor(p.food, p.grams).kcal)}`}</T>
        <Pressable hitSlop={10} onPress={() => { haptic.tap(); onRemove(); }} accessibilityLabel={`Remove ${p.food.name}`}><Icon name="close" size={18} color={c.muted} /></Pressable>
      </Row>
      <Row gap={6}>
        {STEPS.map((x) => <Tag key={x} label={frac(x)} selected={Math.abs(s - x) < 0.01} onPress={() => { haptic.select(); onGrams(x * p.food.serving_g); }} />)}
        <T v="small">{`× ${p.food.serving_name}`}</T>
      </Row>
    </View>
  );
}

export default function AddFood() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { meal = 'breakfast', day } = useLocalSearchParams<{ meal: Meal; day: string }>();
  const [q, setQ] = useState('');
  const { items: results, more } = usePagedSearch((limit, offset) => searchFoods(q, limit, offset), [q]);
  const [recent, setRecent] = useState<(Food & { last_grams: number })[]>([]);
  const [frequent, setFrequent] = useState<(Food & { last_grams: number })[]>([]);
  const [mine, setMine] = useState<Food[]>([]);
  const [templates, setTemplates] = useState<Template[]>([]);
  const [plate, setPlate] = useState<Plate[]>([]);
  const [detail, setDetail] = useState<Food | null>(null);
  const [allMine, setAllMine] = useState(false);

  const refresh = () => { listTemplates().then(setTemplates); recentFoods(8).then(setRecent); frequentFoods(8).then(setFrequent); myFoods().then(setMine); };
  useEffect(refresh, []);

  // tap = on the plate with its usual amount (last time's, else one serving); tap again does nothing
  const put = useCallback((f: Food, grams?: number) => {
    haptic.tap();
    setPlate((cur) => (cur.some((p) => p.food.id === f.id) ? cur : [...cur, { food: f, grams: grams ?? (f as Food & { last_grams?: number }).last_grams ?? f.serving_g }]));
  }, []);
  const setGrams = (id: string, grams: number) => setPlate((cur) => cur.map((p) => (p.food.id === id ? { ...p, grams } : p)));
  const picked = useMemo(() => new Set(plate.map((p) => p.food.id)), [plate]);
  const plateKcal = useMemo(() => sumMacros(plate.map((p) => macrosFor(p.food, p.grams))).kcal, [plate]);

  // whatever is on the plate is logged too, so a template tap never drops foods already picked
  async function logPlate() {
    for (const p of plate) if (p.grams > 0) await logFood(p.food.id, meal, p.grams, day);
    haptic.success();
    done();
  }

  if (detail) {
    const inPlate = plate.find((p) => p.food.id === detail.id);
    return (
      <FoodDetail food={detail} grams={inPlate?.grams ?? detail.serving_g} meal={meal} inPlate={!!inPlate}
        onFavorite={(f) => { setDetail(f); refresh(); }}
        onDone={(g) => { if (g != null) { if (inPlate) setGrams(detail.id, g); else put(detail, g); } setDetail(null); }} />
    );
  }

  const builders: [IconName, string, () => void][] = [
    ['cafe-outline', 'Coffee / tea', () => router.push({ pathname: '/nutrition/drink', params: { meal, day } })],
    ['barbell-outline', 'Protein shake', () => router.push({ pathname: '/nutrition/protein', params: { meal, day } })],
    ['egg-outline', 'Eggs', () => router.push({ pathname: '/nutrition/eggs', params: { meal, day } })],
    ['flash-outline', 'Quick add', () => router.push({ pathname: '/nutrition/food', params: { quick: '1', meal, day } })],
    ['restaurant-outline', 'Home recipe', () => router.push({ pathname: '/nutrition/recipe', params: { meal, day } })],
    ['pricetag-outline', 'From label', () => router.push('/nutrition/food')],
  ];

  const header = (
    <View style={{ gap: space.lg, paddingBottom: space.sm }}>
      {plate.length > 0 && (
        <View style={{ paddingHorizontal: space.lg }}>
          <Section title={`On your plate · ${meal}`}>
            {plate.map((p) => (
              <PlateLine key={p.food.id} p={p} onGrams={(g) => setGrams(p.food.id, g)} onOpen={() => setDetail(p.food)}
                onRemove={() => setPlate((cur) => cur.filter((x) => x.food.id !== p.food.id))} />
            ))}
          </Section>
        </View>
      )}
      {!q && frequent.length > 0 && (
        <View style={{ gap: space.sm }}>
          <T v="small" style={{ paddingHorizontal: space.lg }}>YOUR USUALS</T>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: space.lg }} keyboardShouldPersistTaps="handled">
            {frequent.map((f) => <Tag key={f.id} label={`${f.name.length > 22 ? `${f.name.slice(0, 21)}…` : f.name}`} selected={picked.has(f.id)} onPress={() => put(f, f.last_grams)} />)}
          </ScrollView>
        </View>
      )}
      {!q && templates.length > 0 && (
        <View style={{ paddingHorizontal: space.lg }}>
          <Section title="Meal templates · one tap">
            {templates.map((t) => (
              <Item key={t.id} icon="layers-outline" title={t.name} sub={`${t.items} items · ${Math.round(t.kcal)} kcal · ${Math.round(t.protein)} g protein`}
                right={<T color={c.accent}>Log</T>}
                onPress={async () => { await logTemplate(t.id, meal, day); await logPlate(); }}
                onLongPress={() => Alert.alert('Delete template?', t.name, [{ text: 'Cancel' }, { text: 'Delete', style: 'destructive', onPress: () => deleteTemplate(t.id).then(refresh) }])} />
            ))}
          </Section>
        </View>
      )}
      {!q && recent.length > 0 && (
        <View style={{ paddingHorizontal: space.lg }}>
          <Section title="Recent">
            {recent.map((f) => (
              <Item key={`r-${f.id}`} title={f.name} sub={`${portion(f.last_grams, f.serving_g, f.serving_name)} · ${Math.round(macrosFor(f, f.last_grams).kcal)} kcal`}
                right={<Icon name={picked.has(f.id) ? 'checkmark-circle' : 'add-circle-outline'} size={24} color={c.accent} />}
                onPress={() => put(f, f.last_grams)} onLongPress={() => setDetail(f)} />
            ))}
          </Section>
        </View>
      )}
      {!q && mine.length > 0 && (
        <View style={{ paddingHorizontal: space.lg }}>
          <Section title="My foods & recipes">
            {(allMine ? mine : mine.slice(0, 5)).map((f) => (
              <Item key={`m-${f.id}`} title={f.name} sub={`${Math.round(macrosFor(f, f.serving_g).kcal)} kcal per ${f.serving_name}`}
                right={<Icon name={picked.has(f.id) ? 'checkmark-circle' : 'add-circle-outline'} size={24} color={c.accent} />}
                onPress={() => put(f)} onLongPress={() => setDetail(f)} />
            ))}
            {!allMine && mine.length > 5 && <Item icon="chevron-down" title={`Show all ${mine.length}`} onPress={() => setAllMine(true)} right={<View />} />}
          </Section>
        </View>
      )}
      <T v="small" style={{ paddingHorizontal: space.lg }}>{q ? 'RESULTS' : 'ALL FOODS'}</T>
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      {/* search stays put (never scrolls away), so it keeps focus while results page in below */}
      <View style={{ paddingHorizontal: space.lg, paddingTop: space.lg, gap: space.sm }}>
        <Input placeholder="Search foods (dal, paneer, eggs…)" value={q} onChangeText={setQ} autoFocus clearButtonMode="while-editing" />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} keyboardShouldPersistTaps="handled">
          {builders.map(([icon, label, go]) => (
            <Press key={label} onPress={go} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface }}>
              <Icon name={icon} size={15} color={c.accent} />
              <T v="small" color={c.text}>{label}</T>
            </Press>
          ))}
        </ScrollView>
      </View>
      <FlatList
        data={results}
        keyExtractor={(f) => f.id}
        renderItem={({ item }) => <FoodRow f={item} picked={picked.has(item.id)} onAdd={put} onOpen={setDetail} />}
        extraData={picked}
        ListHeaderComponent={header}
        ListEmptyComponent={q ? <T v="muted" style={{ paddingHorizontal: space.lg }}>No match. Try Quick add or From label above.</T> : undefined}
        onEndReached={more}
        onEndReachedThreshold={0.5}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        automaticallyAdjustKeyboardInsets
        initialNumToRender={12}
        windowSize={7}
        contentContainerStyle={{ paddingTop: space.md, paddingBottom: insets.bottom + 48 + (plate.length ? GLASS_BAR_SPACE : 0) }}
      />
      {plate.length > 0 && (
        <GlassBar>
          <View style={{ flex: 1 }}>
            <Btn icon="checkmark" onPress={logPlate}
              title={`Add ${plate.length} item${plate.length === 1 ? '' : 's'} · ${Math.round(plateKcal)} kcal`} />
          </View>
        </GlassBar>
      )}
    </View>
  );
}

/** Full detail for one food: servings or grams, macros, micros, favourite, customise. */
function FoodDetail({ food, grams: initial, meal, inPlate, onDone, onFavorite }: {
  food: Food; grams: number; meal: string; inPlate: boolean; onDone: (grams: number | null) => void; onFavorite: (f: Food) => void;
}) {
  const c = useColors();
  const [by, setBy] = useState<'serving' | 'grams'>('serving');
  const [amount, setAmount] = useState(`${round(initial / food.serving_g, 2)}`);
  const grams = by === 'serving' ? (num(amount) ?? 0) * food.serving_g : num(amount) ?? 0;
  const m = macrosFor(food, grams);
  return (
    <FormScreen footer={<View style={{ flex: 1 }}><Btn title={inPlate ? 'Update plate' : `Put on ${meal} plate`} icon="checkmark" disabled={grams <= 0} onPress={() => onDone(grams)} /></View>}>
      <Row style={{ justifyContent: 'space-between' }}>
        <View style={{ flex: 1 }}>
          <T v="h2">{food.name}</T>
          <T v="small">Source: {food.source}</T>
        </View>
        <Press scaleTo={0.85} haptics={false} hitSlop={10} onPress={() => { haptic.select(); toggleFavorite(food).then(() => onFavorite({ ...food, favorite: food.favorite ? 0 : 1 })); }}
          accessibilityLabel={food.favorite ? 'Unfavourite' : 'Favourite'}>
          <Icon name={food.favorite ? 'star' : 'star-outline'} color={c.warn} size={24} />
        </Press>
      </Row>
      <Row style={{ flexWrap: 'wrap' }}>
        {([['kcal', m.kcal], ['Protein', m.protein], ['Carbs', m.carbs], ['Fat', m.fat], ['Fibre', m.fibre]] as const).map(([l, v]) => (
          <View key={l} style={{ minWidth: 60 }}><T v="small">{l.toUpperCase()}</T><T v="h3">{l === 'kcal' ? Math.round(v) : v.toFixed(1)}</T></View>
        ))}
      </Row>
      <Segmented value={by} onChange={(v) => { haptic.select(); setBy(v); setAmount(v === 'serving' ? `${round(grams / food.serving_g, 2)}` : `${Math.round(grams)}`); }}
        options={[{ key: 'serving', label: `Servings (${food.serving_name})` }, { key: 'grams', label: 'Grams' }]} />
      {by === 'serving' && (
        <Row gap={6}>
          {['0.5', '1', '1.5', '2', '3'].map((v) => <Tag key={v} label={frac(Number(v))} selected={num(amount) === Number(v)} onPress={() => { haptic.select(); setAmount(v); }} />)}
        </Row>
      )}
      <Input label={by === 'serving' ? 'Servings' : 'Grams'} keyboardType="decimal-pad" value={amount} onChangeText={setAmount} selectTextOnFocus />
      <T v="small">{Math.round(grams)} g total</T>
      {MICROS.some((x) => food[x.k] != null) && (
        <T v="small">
          {MICROS.filter((x) => food[x.k] != null).map((x) => `${x.label} ${round(((food[x.k] as number) * grams) / 100, 1)} ${x.unit}`).join(' · ')}
        </T>
      )}
      <Btn small kind="secondary" icon="create-outline" title="Customize (your label, more macros)"
        onPress={() => router.push({ pathname: '/nutrition/food', params: { from: food.id } })} />
      <Btn title="Back to search" kind="ghost" onPress={() => onDone(null)} />
    </FormScreen>
  );
}
