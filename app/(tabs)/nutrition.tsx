import { useState } from 'react';
import { Alert, Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { DAY_MS, dayKey } from '@/database/db';
import {
  MEALS, type Meal, addWater, copyMeal, dayLogs, deleteLog, saveMealAsTemplate, sumMacros, updateLogGrams, waterTotal,
} from '@/database/repositories/nutrition';
import { useQuery } from '@/hooks/useQuery';
import { useSettings } from '@/hooks/useSettings';
import { useColors } from '@/components/theme';
import { Bar, Btn, Card, Icon, Row, Screen, T } from '@/components/ui';
import { Ring } from '@/components/charts';
import { num } from '@/utils/units';
import { MICROS, sumMicros } from '@/features/nutrition/micros';

function MicrosCard({ logs }: { logs: Awaited<ReturnType<typeof dayLogs>> }) {
  const c = useColors();
  const { goals, profile } = useSettings();
  const [open, setOpen] = useState(false);
  const [info, setInfo] = useState<string | null>(null);
  const { totals, coverage } = sumMicros(logs);
  return (
    <Card>
      <Pressable onPress={() => setOpen(!open)}>
        <Row style={{ justifyContent: 'space-between' }}>
          <Row gap={8}><Icon name="leaf-outline" color={c.good} size={18} /><T v="h3">Micronutrients</T></Row>
          <Icon name={open ? 'chevron-up' : 'chevron-down'} color={c.muted} />
        </Row>
      </Pressable>
      {open && MICRO_GROUPS.map((g) => (
        <View key={g.title} style={{ gap: 6, marginTop: 6 }}>
          <T v="small" color={c.accent}>{g.title.toUpperCase()}</T>
          {MICROS.filter((m) => g.keys.includes(m.k)).map((m) => {
            const target = m.target(profile.sex, goals.kcal);
            const v = totals[m.k] ?? 0;
            const cov = coverage(m.k);
            const over = m.limit && v > target;
            const amount = `${v < 10 ? v.toFixed(v < 1 ? 2 : 1) : Math.round(v)} ${m.unit}`;
            return (
              <Pressable key={m.k} onPress={() => setInfo(info === m.k ? null : m.k)} style={{ gap: 3, paddingVertical: 2 }}>
                <Row style={{ justifyContent: 'space-between' }}>
                  <Row gap={4}>
                    <T v="small">{m.label}{m.limit ? ' · limit' : m.infoOnly ? ' · info' : ''}</T>
                    <Icon name="information-circle-outline" size={13} color={c.muted} />
                  </Row>
                  <T v="small" color={over ? c.danger : undefined}>
                    {cov === 0 ? 'no data' : m.infoOnly ? amount : `${amount} / ${target}`}{cov > 0 && cov < 0.95 ? ` · ${Math.round(cov * 100)}% known` : ''}
                  </T>
                </Row>
                {!m.infoOnly && <Bar value={v} max={target} color={over ? c.danger : m.limit ? c.warn : c.good} />}
                {info === m.k && <T v="small" color={c.text}>{m.info}</T>}
              </Pressable>
            );
          })}
        </View>
      ))}
      {open && <T v="small">Tap any nutrient for what it does and why its target is set. "% known" = share of today's calories from foods with that nutrient recorded.</T>}
    </Card>
  );
}

const MICRO_GROUPS: { title: string; keys: string[] }[] = [
  { title: 'Limits', keys: ['sugar', 'sat_fat', 'sodium_mg', 'cholesterol_mg'] },
  { title: 'Vitamins', keys: ['vit_a_ug', 'vit_c_mg', 'vit_d_ug', 'vit_e_mg', 'vit_k_ug', 'thiamin_mg', 'riboflavin_mg', 'niacin_mg', 'vit_b6_mg', 'folate_ug', 'vit_b12_ug'] },
  { title: 'Minerals', keys: ['calcium_mg', 'iron_mg', 'magnesium_mg', 'potassium_mg', 'zinc_mg', 'phosphorus_mg', 'selenium_ug', 'copper_mg', 'manganese_mg'] },
  { title: 'Omega-3', keys: ['omega3_ala_g', 'epa_dha_g'] },
];

const MEAL_ICON = { breakfast: 'sunny', lunch: 'restaurant', snacks: 'cafe', dinner: 'moon' } as const;
const title = (m: string) => m[0].toUpperCase() + m.slice(1);

export default function Nutrition() {
  const c = useColors();
  const goals = useSettings((s) => s.goals);
  const [offset, setOffset] = useState(0);
  const day = dayKey(Date.now() - offset * DAY_MS);
  const { data, reload } = useQuery(async () => ({ logs: await dayLogs(day), water: await waterTotal(day) }), [day]);
  const logs = data?.logs ?? [];
  const tot = sumMacros(logs.map((l) => l.m));
  const mealColor: Record<Meal, string> = { breakfast: c.carbs, lunch: c.accent, snacks: c.fat, dinner: c.protein };

  const mealMenu = (meal: Meal) => Alert.alert(title(meal), undefined, [
    { text: `Copy yesterday's ${meal}`, onPress: async () => {
      const n = await copyMeal(dayKey(Date.now() - (offset + 1) * DAY_MS), meal, day, meal);
      if (!n) Alert.alert('Nothing to copy', `No ${meal} logged the previous day.`);
      reload();
    } },
    { text: 'Save as meal template', onPress: () => Alert.prompt
      ? Alert.prompt('Template name', undefined, (name) => name && saveMealAsTemplate(name, day, meal))
      : saveMealAsTemplate(`${title(meal)} ${day}`, day, meal).then(() => Alert.alert('Saved', 'Find it under Add food → templates.')) },
    { text: 'Cancel', style: 'cancel' },
  ]);

  const editLog = (id: string, name: string, grams: number) => Alert.prompt
    ? Alert.prompt(name, 'Grams', (v) => { const g = num(v ?? ''); if (g && g > 0) updateLogGrams(id, g).then(reload); }, 'plain-text', `${grams}`, 'decimal-pad')
    : Alert.alert(name, `${Math.round(grams)} g`, [
      { text: '−25%', onPress: () => updateLogGrams(id, grams * 0.75).then(reload) },
      { text: '+25%', onPress: () => updateLogGrams(id, grams * 1.25).then(reload) },
      { text: 'Close', style: 'cancel' },
    ]);
  const left = goals.kcal - tot.kcal;

  return (
    <Screen>
      <Row style={{ justifyContent: 'space-between' }}>
        <Pressable hitSlop={12} onPress={() => setOffset(offset + 1)}><Icon name="chevron-back" /></Pressable>
        <T v="h3">{offset === 0 ? 'Today' : offset === 1 ? 'Yesterday' : new Date(Date.now() - offset * DAY_MS).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })}</T>
        <Pressable hitSlop={12} disabled={offset === 0} onPress={() => setOffset(offset - 1)}><Icon name="chevron-forward" color={offset === 0 ? c.border : c.text} /></Pressable>
      </Row>

      {/* summary: eaten / remaining / target (MacroFactor pattern) + macro bars */}
      <Card>
        <Row style={{ justifyContent: 'space-around' }}>
          <View style={{ alignItems: 'center' }}><T v="h2">{Math.round(tot.kcal).toLocaleString()}</T><T v="small">Eaten</T></View>
          <Ring value={tot.kcal} max={goals.kcal} size={96} stroke={9} label={`${Math.abs(Math.round(left))}`} sub={left >= 0 ? 'left' : 'over'} />
          <View style={{ alignItems: 'center' }}><T v="h2">{goals.kcal.toLocaleString()}</T><T v="small">Target</T></View>
        </Row>
        <Row gap={10}>
          {([['Protein', tot.protein, goals.protein, c.protein], ['Carbs', tot.carbs, goals.carbs, c.carbs], ['Fat', tot.fat, goals.fat, c.fat]] as const).map(([l, v, g, col]) => (
            <View key={l} style={{ flex: 1, gap: 4 }}>
              <T v="small">{l}</T>
              <Bar value={v} max={g} color={col} />
              <T v="small">{Math.round(v)}/{g} g</T>
            </View>
          ))}
        </Row>
      </Card>

      {MEALS.map((meal) => {
        const items = logs.filter((l) => l.meal === meal);
        const mt = sumMacros(items.map((i) => i.m));
        // no per-meal targets: eat your day however you like; only the daily total matters
        const share = goals.kcal ? Math.round((mt.kcal / goals.kcal) * 100) : 0;
        return (
          <Card key={meal}>
            <Row>
              <Ring value={mt.kcal} max={goals.kcal} size={46} stroke={5} color={mealColor[meal]} label="" />
              <View style={{ position: 'absolute', left: 13, top: 13 }}><Icon name={MEAL_ICON[meal]} size={20} color={mealColor[meal]} /></View>
              <Pressable style={{ flex: 1 }} onLongPress={() => mealMenu(meal)} onPress={() => items.length && mealMenu(meal)}>
                <T v="h3">{title(meal)}</T>
                <T v="small">{items.length ? `${Math.round(mt.kcal)} kcal · ${Math.round(mt.protein)} g protein · ${share}% of day` : 'Nothing logged'}</T>
              </Pressable>
              <Pressable onPress={() => router.push({ pathname: '/nutrition/add', params: { meal, day } })} accessibilityLabel={`Add food to ${meal}`}
                style={({ pressed }) => ({ width: 40, height: 40, borderRadius: 20, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.8 : 1 })}>
                <Icon name="add" size={24} color={c.accentText} />
              </Pressable>
            </Row>
            {items.map((l) => (
              <Pressable key={l.log_id} onPress={() => editLog(l.log_id, l.name, l.grams)}
                onLongPress={() => Alert.alert('Remove item?', l.name, [{ text: 'Cancel' }, { text: 'Remove', style: 'destructive', onPress: () => deleteLog(l.log_id).then(reload) }])}
                style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', paddingVertical: 8, borderTopWidth: 1, borderColor: c.border, opacity: pressed ? 0.6 : 1 })}>
                <View style={{ flex: 1 }}>
                  <T numberOfLines={1}>{l.name}</T>
                  <T v="small">{Math.round(l.grams)} g · P {l.m.protein.toFixed(0)} · C {l.m.carbs.toFixed(0)} · F {l.m.fat.toFixed(0)}</T>
                </View>
                <T v="h3">{Math.round(l.m.kcal)}</T>
              </Pressable>
            ))}
          </Card>
        );
      })}

      <Card>
        <Row style={{ justifyContent: 'space-between' }}>
          <Row gap={6}><Icon name="water" color={c.protein} size={18} /><T v="h3">{((data?.water ?? 0) / 1000).toFixed(2)} L</T><T v="small">of {(goals.waterMl / 1000).toFixed(1)} L</T></Row>
        </Row>
        <Bar value={data?.water ?? 0} max={goals.waterMl} color={c.protein} />
        <Row>
          {[250, 500, 750].map((ml) => <Btn key={ml} small kind="secondary" icon="water-outline" title={`${ml}`} onPress={() => addWater(ml, day).then(reload)} style={{ flex: 1 }} />)}
        </Row>
      </Card>

      <MicrosCard logs={logs} />
      <T v="small" style={{ textAlign: 'center' }}>Tap a food to change grams · hold to remove · tap a meal for copy/template</T>
    </Screen>
  );
}
