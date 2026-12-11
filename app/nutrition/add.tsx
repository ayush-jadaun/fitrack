import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Alert } from '@/components/Dialog';
import { router, useLocalSearchParams } from 'expo-router';
import {
  type Food, type Meal, type Template, deleteTemplate, listTemplates, logFood, logTemplate, macrosFor, myFoods, recentFoods, searchFoods, toggleFavorite,
} from '@/database/repositories/nutrition';
import { useColors } from '@/components/theme';
import { Btn, CardSection, Icon, Input, Item, Row, Screen, Segmented, T } from '@/components/ui';
import { num, round } from '@/utils/units';
import { MICROS } from '@/features/nutrition/micros';

export default function AddFood() {
  const c = useColors();
  const { meal = 'breakfast', day } = useLocalSearchParams<{ meal: Meal; day: string }>();
  const [q, setQ] = useState('');
  const [foods, setFoods] = useState<Food[]>([]);
  const [recent, setRecent] = useState<(Food & { last_grams: number })[]>([]);
  const [mine, setMine] = useState<Food[]>([]);
  const [templates, setTemplates] = useState<Template[]>([]);
  const [sel, setSel] = useState<Food | null>(null);
  const [amount, setAmount] = useState('1');
  const [by, setBy] = useState<'serving' | 'grams'>('serving');

  const refresh = () => {
    listTemplates().then(setTemplates); recentFoods(8).then(setRecent); myFoods().then(setMine);
  };
  // one query per keystroke: drop answers to older searches so a slow "a" can't overwrite "aloo"
  useEffect(() => {
    let live = true;
    searchFoods(q).then((r) => live && setFoods(r));
    return () => { live = false; };
  }, [q]);
  // pick a food; recents open with the amount you used last time
  const pick = (f: Food, lastGrams?: number) => {
    setSel(f);
    if (lastGrams) { setBy('grams'); setAmount(`${Math.round(lastGrams)}`); } else { setBy('serving'); setAmount('1'); }
  };
  useEffect(refresh, []);

  const grams = sel ? (by === 'serving' ? (num(amount) ?? 0) * sel.serving_g : num(amount) ?? 0) : 0;
  const m = sel ? macrosFor(sel, grams) : null;

  async function add() {
    if (!sel || grams <= 0) return;
    await logFood(sel.id, meal, grams, day);
    if (router.canGoBack()) router.back(); else router.replace('/nutrition');
  }

  if (sel && m) {
    return (
      <Screen>
        <Row style={{ justifyContent: 'space-between' }}>
          <View style={{ flex: 1 }}>
            <T v="h2">{sel.name}</T>
            <T v="small">Source: {sel.source}</T>
          </View>
          <Pressable hitSlop={10} onPress={() => toggleFavorite(sel).then(() => setSel({ ...sel, favorite: sel.favorite ? 0 : 1 }))}>
            <Icon name={sel.favorite ? 'star' : 'star-outline'} color={c.warn} size={24} />
          </Pressable>
        </Row>
        <Segmented value={by} onChange={(v) => { setBy(v); setAmount(v === 'serving' ? '1' : `${sel.serving_g}`); }}
          options={[{ key: 'serving', label: `Servings (${sel.serving_name})` }, { key: 'grams', label: 'Grams' }]} />
        <Row>
          {by === 'serving' && ['0.5', '1', '2', '3', '4'].map((v) => <Btn key={v} small kind={amount === v ? 'primary' : 'secondary'} title={v} onPress={() => setAmount(v)} style={{ flex: 1 }} />)}
        </Row>
        <Input label={by === 'serving' ? 'Servings' : 'Grams'} keyboardType="decimal-pad" value={amount} onChangeText={setAmount} selectTextOnFocus />
        <Row style={{ flexWrap: 'wrap' }}>
          {([['kcal', m.kcal], ['Protein', m.protein], ['Carbs', m.carbs], ['Fat', m.fat], ['Fibre', m.fibre]] as const).map(([l, v]) => (
            <View key={l} style={{ minWidth: 60 }}><T v="small">{l.toUpperCase()}</T><T v="h3">{l === 'kcal' ? Math.round(v) : v.toFixed(1)}</T></View>
          ))}
        </Row>
        <T v="small">{Math.round(grams)} g total</T>
        {MICROS.some((x) => sel[x.k] != null) && (
          <T v="small">
            {MICROS.filter((x) => sel[x.k] != null).map((x) => `${x.label} ${round(((sel[x.k] as number) * grams) / 100, 1)} ${x.unit}`).join(' · ')}
          </T>
        )}
        <Btn title={`Add to ${meal}`} icon="add" onPress={add} disabled={grams <= 0} />
        <Btn small kind="secondary" icon="create-outline" title="Customize (your label, more macros)"
          onPress={() => router.push({ pathname: '/nutrition/food', params: { from: sel.id } })} />
        <Btn title="Back to search" kind="ghost" onPress={() => setSel(null)} />
      </Screen>
    );
  }

  return (
    <Screen>
      <Input placeholder="Search foods (dal, paneer, eggs…)" value={q} onChangeText={setQ} autoFocus />
      {/* three ways to log something that's not in the list */}
      <Row gap={8}>
        <Btn small kind="secondary" icon="cafe-outline" title="Coffee / tea" style={{ flex: 1 }}
          onPress={() => router.push({ pathname: '/nutrition/drink', params: { meal, day } })} />
        <Btn small kind="secondary" icon="restaurant-outline" title="Home recipe" style={{ flex: 1 }}
          onPress={() => router.push({ pathname: '/nutrition/recipe', params: { meal, day } })} />
      </Row>
      <Row gap={8}>
        <Btn small kind="secondary" icon="flash-outline" title="Quick add" style={{ flex: 1 }}
          onPress={() => router.push({ pathname: '/nutrition/food', params: { quick: '1', meal, day } })} />
        <Btn small kind="secondary" icon="pricetag-outline" title="From label" style={{ flex: 1 }}
          onPress={() => router.push('/nutrition/food')} />
      </Row>
      <Btn small kind="secondary" icon="barbell-outline" title="Protein shake (whey, yeast, plant…)"
        onPress={() => router.push({ pathname: '/nutrition/protein', params: { meal, day } })} />
      <Btn small kind="secondary" icon="egg-outline" title="Eggs (whole / whites)"
        onPress={() => router.push({ pathname: '/nutrition/eggs', params: { meal, day } })} />
      {!q && templates.length > 0 && (
        <CardSection title="Meal templates (one tap)" icon="layers" color={c.protein}>
          {templates.map((t) => (
            <Item key={t.id} icon="layers-outline" title={t.name} sub={`${t.items} items · ${Math.round(t.kcal)} kcal · ${Math.round(t.protein)} g protein`}
              right={<T color={c.accent}>Add</T>}
              onPress={async () => { await logTemplate(t.id, meal, day); if (router.canGoBack()) router.back(); else router.replace('/nutrition'); }}
              onLongPress={() => Alert.alert('Delete template?', t.name, [{ text: 'Cancel' }, { text: 'Delete', style: 'destructive', onPress: () => deleteTemplate(t.id).then(refresh) }])} />
          ))}
        </CardSection>
      )}
      {!q && recent.length > 0 && (
        <CardSection title="Recent" icon="time-outline" color={c.protein}>
          {recent.map((f) => (
            <Item key={`r-${f.id}`} icon="refresh-outline" title={f.name}
              sub={`Last time ${Math.round(f.last_grams)} g · ${Math.round(macrosFor(f, f.last_grams).kcal)} kcal`}
              right={<T color={c.accent}>Add</T>}
              onPress={async () => { await logFood(f.id, meal, f.last_grams, day); if (router.canGoBack()) router.back(); else router.replace('/nutrition'); }}
              onLongPress={() => pick(f, f.last_grams)} />
          ))}
        </CardSection>
      )}
      {!q && mine.length > 0 && (
        <CardSection title="My foods & recipes" icon="bookmark-outline" color={c.accent}>
          {mine.map((f) => (
            <Item key={`m-${f.id}`} icon={f.source.startsWith('Home recipe') ? 'restaurant-outline' : f.source.startsWith('Drink') ? 'cafe-outline' : 'create-outline'}
              title={f.name} sub={`${Math.round(macrosFor(f, f.serving_g).kcal)} kcal · ${macrosFor(f, f.serving_g).protein.toFixed(1)} g P per ${f.serving_name}`}
              onPress={() => pick(f)} />
          ))}
        </CardSection>
      )}
      <CardSection title={q ? 'Results' : 'All foods'} icon={q ? 'search' : 'nutrition-outline'} color={c.warn}>
        {foods.map((f) => (
          <Item key={f.id} icon={f.favorite ? 'star' : f.is_custom ? 'create-outline' : 'nutrition-outline'} iconColor={f.favorite ? c.warn : undefined}
            title={f.name} sub={`${Math.round(macrosFor(f, f.serving_g).kcal)} kcal · ${macrosFor(f, f.serving_g).protein.toFixed(1)} g P per ${f.serving_name}`}
            onPress={() => pick(f)} />
        ))}
        {foods.length === 0 && <T v="muted">No match. Create a custom food from the label.</T>}
      </CardSection>
    </Screen>
  );
}
