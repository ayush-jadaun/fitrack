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
import { Bar, Btn, Icon, Item, Row, Screen, Section, T } from '@/components/ui';
import { num } from '@/utils/units';
import { MICROS, sumMicros } from '@/features/nutrition/micros';

function MicrosSection({ logs }: { logs: Awaited<ReturnType<typeof dayLogs>> }) {
  const c = useColors();
  const { goals, profile } = useSettings();
  const [open, setOpen] = useState(false);
  const { totals, coverage } = sumMicros(logs);
  return (
    <Section title="Micronutrients" right={<Pressable hitSlop={10} onPress={() => setOpen(!open)}><Icon name={open ? 'chevron-up' : 'chevron-down'} color={c.muted} /></Pressable>}>
      {open && MICROS.map((m) => {
        const target = m.target(profile.sex, goals.kcal);
        const v = totals[m.k] ?? 0;
        const cov = coverage(m.k);
        const over = m.limit && v > target;
        return (
          <View key={m.k} style={{ gap: 3 }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <T v="muted">{m.label}{m.limit ? ' (limit)' : ''}</T>
              <T v="muted" color={over ? c.danger : undefined}>
                {cov > 0 ? `${v < 10 ? v.toFixed(1) : Math.round(v)} / ${target} ${m.unit}` : 'no data'}{cov > 0 && cov < 0.95 ? ` · ${Math.round(cov * 100)}% known` : ''}
              </T>
            </Row>
            <Bar value={v} max={target} color={over ? c.danger : m.limit ? c.warn : c.good} />
          </View>
        );
      })}
      {open && <T v="small">"% known" = share of today's calories from foods with that nutrient recorded. Add micros to custom foods from their labels.</T>}
    </Section>
  );
}

const MEAL_ICON ={ breakfast: 'sunny-outline', lunch: 'restaurant-outline', snacks: 'cafe-outline', dinner: 'moon-outline' } as const;
const title = (m: string) => m[0].toUpperCase() + m.slice(1);

export default function Nutrition() {
  const c = useColors();
  const goals = useSettings((s) => s.goals);
  const [offset, setOffset] = useState(0);
  const day = dayKey(Date.now() - offset * DAY_MS);
  const { data, reload } = useQuery(async () => ({ logs: await dayLogs(day), water: await waterTotal(day) }), [day]);
  const logs = data?.logs ?? [];
  const tot = sumMacros(logs.map((l) => l.m));

  const mealMenu = (meal: Meal) => Alert.alert(title(meal), undefined, [
    { text: `Copy yesterday's ${meal}`, onPress: async () => {
      const n = await copyMeal(dayKey(Date.now() - (offset + 1) * DAY_MS), meal, day, meal);
      if (!n) Alert.alert('Nothing to copy', `No ${meal} logged the previous day.`);
      reload();
    } },
    { text: 'Save as meal template', onPress: () => Alert.prompt
      ? Alert.prompt('Template name', undefined, (name) => name && saveMealAsTemplate(name, day, meal))
      : saveMealAsTemplate(`${title(meal)} ${day}`, day, meal).then(() => Alert.alert('Saved', 'Rename it from the Add food screen later.')) },
    { text: 'Cancel', style: 'cancel' },
  ]);

  const editLog = (id: string, name: string, grams: number) => Alert.prompt
    ? Alert.prompt(name, 'Grams', (v) => { const g = num(v ?? ''); if (g && g > 0) updateLogGrams(id, g).then(reload); }, 'plain-text', `${grams}`, 'decimal-pad')
    : Alert.alert(name, `${grams} g`, [
      { text: '−25%', onPress: () => updateLogGrams(id, grams * 0.75).then(reload) },
      { text: '+25%', onPress: () => updateLogGrams(id, grams * 1.25).then(reload) },
      { text: 'Close', style: 'cancel' },
    ]);

  return (
    <Screen>
      <Row style={{ justifyContent: 'space-between' }}>
        <Pressable hitSlop={12} onPress={() => setOffset(offset + 1)}><Icon name="chevron-back" /></Pressable>
        <T v="h3">{offset === 0 ? 'Today' : offset === 1 ? 'Yesterday' : new Date(Date.now() - offset * DAY_MS).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })}</T>
        <Pressable hitSlop={12} disabled={offset === 0} onPress={() => setOffset(offset - 1)}><Icon name="chevron-forward" color={offset === 0 ? c.border : c.text} /></Pressable>
      </Row>

      <View style={{ alignItems: 'center' }}>
        <T v="big" color={tot.kcal > goals.kcal ? c.danger : c.text}>{Math.round(goals.kcal - tot.kcal)}</T>
        <T v="muted">kcal {tot.kcal > goals.kcal ? 'over' : 'remaining'} · {Math.round(tot.kcal)} eaten of {goals.kcal}</T>
      </View>
      <View style={{ gap: 8 }}>
        {([['Protein', tot.protein, goals.protein, c.protein], ['Carbs', tot.carbs, goals.carbs, c.carbs], ['Fat', tot.fat, goals.fat, c.fat], ['Fibre', tot.fibre, goals.fibre, c.good]] as const).map(([l, v, g, col]) => (
          <View key={l} style={{ gap: 4 }}>
            <Row style={{ justifyContent: 'space-between' }}><T v="muted">{l}</T><T v="muted">{Math.round(v)} / {g} g</T></Row>
            <Bar value={v} max={g} color={col} />
          </View>
        ))}
      </View>

      <Section title="Water" right={<T v="muted">{Math.round(data?.water ?? 0)} / {goals.waterMl} ml</T>}>
        <Row>
          {[250, 500, 750].map((ml) => <Btn key={ml} small kind="secondary" icon="water-outline" title={`${ml}`} onPress={() => addWater(ml, day).then(reload)} style={{ flex: 1 }} />)}
        </Row>
      </Section>

      {MEALS.map((meal) => {
        const items = logs.filter((l) => l.meal === meal);
        const mt = sumMacros(items.map((i) => i.m));
        return (
          <Section key={meal} title={`${title(meal)} · ${Math.round(mt.kcal)} kcal · ${Math.round(mt.protein)} g P`}
            right={<Row gap={14}>
              <Pressable hitSlop={8} onPress={() => mealMenu(meal)}><Icon name="ellipsis-horizontal" color={c.muted} /></Pressable>
              <Pressable hitSlop={8} onPress={() => router.push({ pathname: '/nutrition/add', params: { meal, day } })}><Icon name="add-circle" color={c.accent} size={24} /></Pressable>
            </Row>}>
            {items.map((l) => (
              <Item key={l.log_id} icon={MEAL_ICON[meal]} title={l.name}
                sub={`${Math.round(l.grams)} g · P ${l.m.protein.toFixed(1)} · C ${l.m.carbs.toFixed(1)} · F ${l.m.fat.toFixed(1)}`}
                right={<T v="h3">{Math.round(l.m.kcal)}</T>}
                onPress={() => editLog(l.log_id, l.name, l.grams)}
                onLongPress={() => Alert.alert('Remove item?', l.name, [{ text: 'Cancel' }, { text: 'Remove', style: 'destructive', onPress: () => deleteLog(l.log_id).then(reload) }])}
              />
            ))}
          </Section>
        );
      })}
      <MicrosSection logs={logs} />
      <T v="small">Tap an item to change grams, hold to remove. ••• copies yesterday's meal or saves it as a template.</T>
    </Screen>
  );
}
