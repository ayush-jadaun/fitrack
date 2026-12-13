import { memo, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import Swipeable from 'react-native-gesture-handler/ReanimatedSwipeable';
import { Alert } from '@/components/Dialog';
import { router } from 'expo-router';
import { DAY_MS, dayKey, startOfDay } from '@/database/db';
import {
  MEALS, type LogRow, type Meal, addWater, copyMeal, dayLogs, logAgain, removeLog, saveMealAsTemplate, sumMacros, waterTotal,
} from '@/database/repositories/nutrition';
import { useQuery } from '@/hooks/useQuery';
import { useSettings } from '@/hooks/useSettings';
import { useColors } from '@/components/theme';
import { haptic } from '@/components/motion';
import { toast } from '@/components/undo';
import { Bar, Btn, Card, Icon, Press, Row, Screen, T } from '@/components/ui';
import { Ring } from '@/components/charts';
import { ActionSheet } from '@/components/nm/action-sheet';
import { MICROS, sumMicros } from '@/features/nutrition/micros';
import { portion } from '@/features/nutrition/portion';
import { EditLogSheet } from '@/components/EditLogSheet';
import { ReminderBell } from '@/components/ReminderBell';

const MICRO_GROUPS: { title: string; keys: string[] }[] = [
  { title: 'Limits', keys: ['sugar', 'sat_fat', 'sodium_mg', 'cholesterol_mg'] },
  { title: 'Vitamins', keys: ['vit_a_ug', 'vit_c_mg', 'vit_d_ug', 'vit_e_mg', 'vit_k_ug', 'thiamin_mg', 'riboflavin_mg', 'niacin_mg', 'vit_b6_mg', 'folate_ug', 'vit_b12_ug'] },
  { title: 'Minerals', keys: ['calcium_mg', 'iron_mg', 'magnesium_mg', 'potassium_mg', 'zinc_mg', 'phosphorus_mg', 'selenium_ug', 'copper_mg', 'manganese_mg'] },
  { title: 'Omega-3', keys: ['omega3_ala_g', 'epa_dha_g'] },
];

const MEAL_ICON = { breakfast: 'sunny', lunch: 'restaurant', snacks: 'cafe', dinner: 'moon' } as const;
const title = (m: string) => m[0].toUpperCase() + m.slice(1);
const mealNow = (): Meal => { const h = new Date().getHours(); return h < 11 ? 'breakfast' : h < 16 ? 'lunch' : h < 19 ? 'snacks' : 'dinner'; };

/** Fibre + every micronutrient, behind one "Details" row. Only computed when opened. */
function Details({ logs, fibre }: { logs: LogRow[]; fibre: number }) {
  const c = useColors();
  const { goals, profile } = useSettings();
  const [open, setOpen] = useState(false);
  const [info, setInfo] = useState<string | null>(null);
  const micro = useMemo(() => (open ? sumMicros(logs) : null), [open, logs]);
  return (
    <Card>
      <Press haptics={false} onPress={() => { haptic.select(); setOpen(!open); }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <Row gap={8} style={{ flex: 1 }}>
            <Icon name="leaf-outline" color={c.good} size={18} />
            <T v="h3">Details</T>
            <T v="small" numberOfLines={1}>{`fibre ${Math.round(fibre)} g · vitamins · minerals`}</T>
          </Row>
          <Icon name={open ? 'chevron-up' : 'chevron-down'} color={c.muted} />
        </Row>
      </Press>
      {micro && logs.length > 0 && (() => {
        const known = micro.coverage('iron_mg');
        return <T v="small" color={known < 0.8 ? c.warn : c.muted}>{known >= 0.95 ? "Based on all of today's food" : `Based on ${Math.round(known * 100)}% of today's food · the rest has no vitamin data`}</T>;
      })()}
      {micro && MICRO_GROUPS.map((g) => (
        <View key={g.title} style={{ gap: 6, marginTop: 6 }}>
          <T v="small" color={c.accent}>{g.title.toUpperCase()}</T>
          {MICROS.filter((m) => g.keys.includes(m.k)).map((m) => {
            const target = m.target(profile.sex, goals.kcal);
            const v = micro.totals[m.k] ?? 0;
            const cov = micro.coverage(m.k);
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
    </Card>
  );
}

/** "Dal · 1 katori · 180 kcal". Tap edits, swipe left deletes (with Undo), hold for more. */
const LogLine = memo(function LogLine({ l, onEdit, onDelete, onMenu }: {
  l: LogRow; onEdit: (l: LogRow) => void; onDelete: (l: LogRow) => void; onMenu: (l: LogRow) => void;
}) {
  const c = useColors();
  return (
    <Swipeable friction={2} rightThreshold={60} overshootRight={false} onSwipeableOpen={() => onDelete(l)}
      renderRightActions={() => (
        <View style={{ backgroundColor: c.danger, justifyContent: 'center', alignItems: 'flex-end', paddingHorizontal: 18, width: 96, borderRadius: 10 }}>
          <Icon name="trash-outline" color="#fff" />
        </View>
      )}>
      <Pressable onPress={() => onEdit(l)} onLongPress={() => { haptic.select(); onMenu(l); }}
        style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 10, backgroundColor: c.surface, opacity: pressed ? 0.6 : 1 })}>
        <T numberOfLines={1} style={{ flex: 1 }}>
          {l.name}<T v="muted">{` · ${portion(l.grams, l.serving_g, l.serving_name)}`}</T>
        </T>
        <T v="h3" style={{ fontVariant: ['tabular-nums'] }}>{`${Math.round(l.m.kcal)}`}</T>
        <T v="small">kcal</T>
      </Pressable>
    </Swipeable>
  );
});

export default function Nutrition() {
  const c = useColors();
  const goals = useSettings((s) => s.goals);
  const [offset, setOffset] = useState(0);
  // noon of the real today, read every render: the screen can stay mounted past midnight and must roll over
  const opened = startOfDay() + DAY_MS / 2;
  const day = dayKey(opened - offset * DAY_MS);
  const { data, reload } = useQuery(async () => ({ logs: await dayLogs(day), water: await waterTotal(day) }), [day]);
  const [editing, setEditing] = useState<LogRow | null>(null);
  const [menuFor, setMenuFor] = useState<LogRow | null>(null);
  const [mealMenu, setMealMenu] = useState<Meal | null>(null);

  // one pass over the day: totals plus per-meal groups
  const { logs, tot, byMeal } = useMemo(() => {
    const ls = data?.logs ?? [];
    const groups = Object.fromEntries(MEALS.map((m) => [m, [] as LogRow[]])) as Record<Meal, LogRow[]>;
    for (const l of ls) groups[l.meal].push(l);
    return {
      logs: ls, tot: sumMacros(ls.map((l) => l.m)),
      byMeal: MEALS.map((m) => ({ meal: m, items: groups[m], kcal: sumMacros(groups[m].map((i) => i.m)).kcal })),
    };
  }, [data?.logs]);
  const mealColor: Record<Meal, string> = { breakfast: c.carbs, lunch: c.accent, snacks: c.fat, dinner: c.protein };
  const left = goals.kcal - tot.kcal;
  const water = data?.water ?? 0;

  const add = (meal: Meal) => router.push({ pathname: '/nutrition/add', params: { meal, day } });
  const del = async (l: LogRow) => {
    haptic.heavy();
    const restore = await removeLog(l.log_id);
    reload();
    toast(`Deleted ${l.name}`, async () => { await restore(); reload(); });
  };
  const copyPrev = async (meal: Meal) => {
    const n = await copyMeal(dayKey(opened - (offset + 1) * DAY_MS), meal, day, meal);
    if (!n) { haptic.error(); Alert.alert('Nothing to copy', `No ${meal} logged the previous day.`); }
    reload();
  };
  const saveTemplate = (meal: Meal) => (Alert.prompt
    ? Alert.prompt('Template name', undefined, (name) => name && saveMealAsTemplate(name, day, meal).then(() => haptic.success()))
    : saveMealAsTemplate(`${title(meal)} ${day}`, day, meal).then(() => { haptic.success(); Alert.alert('Saved', 'Find it under Add food → templates.'); }));

  const dateLabel = offset === 0 ? 'Today' : offset === 1 ? 'Yesterday'
    : new Date(opened - offset * DAY_MS).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });

  return (
    <>
      <Screen
        sticky={
          <Row style={{ justifyContent: 'space-between' }}>
            <Pressable hitSlop={12} onPress={() => { haptic.select(); setOffset(offset + 1); }} accessibilityLabel="Previous day"><Icon name="chevron-back" /></Pressable>
            <T v="h3">{dateLabel}</T>
            <Pressable hitSlop={12} disabled={offset === 0} onPress={() => { haptic.select(); setOffset(offset - 1); }} accessibilityLabel="Next day"><Icon name="chevron-forward" color={offset === 0 ? c.border : c.text} /></Pressable>
          </Row>
        }
        footer={<View style={{ flex: 1 }}><Btn title={`Add food · ${title(mealNow())}`} icon="add" onPress={() => add(mealNow())} /></View>}
      >
        {/* hero: the one number that matters, top-left; macros as one compact row */}
        <Card>
          <Row style={{ justifyContent: 'space-between' }}>
            <View style={{ flex: 1 }}>
              <T v="huge" color={left < 0 ? c.danger : undefined}>{Math.abs(Math.round(left)).toLocaleString()}</T>
              <T v="muted">{`kcal ${left >= 0 ? 'left' : 'over'} · ${Math.round(tot.kcal).toLocaleString()} of ${goals.kcal.toLocaleString()} eaten`}</T>
            </View>
            <Ring value={tot.kcal} max={goals.kcal} size={64} stroke={7} label="" />
          </Row>
          <Row gap={12} style={{ marginTop: 6 }}>
            {([['Protein', tot.protein, goals.protein, c.protein], ['Carbs', tot.carbs, goals.carbs, c.carbs], ['Fat', tot.fat, goals.fat, c.fat]] as const).map(([l, v, g, col]) => (
              <View key={l} style={{ flex: 1, gap: 4 }}>
                <Row gap={4}><T v="h3" color={col}>{`${Math.round(v)}`}</T><T v="small">{`/ ${g} g`}</T></Row>
                <Bar value={v} max={g} color={col} />
                <T v="small">{l}</T>
              </View>
            ))}
          </Row>
        </Card>

        {byMeal.map(({ meal, items, kcal }) => (
          <Card key={meal} style={{ gap: 0 }}>
            <Row>
              <Icon name={MEAL_ICON[meal]} size={18} color={mealColor[meal]} />
              <Press haptics={false} style={{ flex: 1 }} onPress={() => setMealMenu(meal)} accessibilityLabel={`${meal} options`}>
                <Row gap={6}><T v="h3">{title(meal)}</T>{items.length > 0 && <T v="small">{`${Math.round(kcal)} kcal`}</T>}</Row>
              </Press>
              {meal === 'lunch' && <ReminderBell kind="lunch" size={18} />}
              {meal === 'dinner' && <ReminderBell kind="eveningCheck" size={18} />}
              <Press onPress={() => add(meal)} accessibilityLabel={`Add food to ${meal}`} scaleTo={0.9}
                style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: `${c.accent}26`, alignItems: 'center', justifyContent: 'center' }}>
                <Icon name="add" size={20} color={c.accent} />
              </Press>
            </Row>
            {items.map((l) => <LogLine key={l.log_id} l={l} onEdit={setEditing} onDelete={del} onMenu={setMenuFor} />)}
          </Card>
        ))}

        {/* water: one compact row */}
        <Card>
          <Row gap={8}>
            <Icon name="water" color={c.protein} size={18} />
            <T v="h3">{`${(water / 1000).toFixed(2)} L`}</T>
            <T v="small" numberOfLines={1} style={{ flex: 1 }}>{`of ${(goals.waterMl / 1000).toFixed(1)} L`}</T>
            {[250, 500, 750].map((ml) => (
              <Press key={ml} onPress={() => addWater(ml, day).then(reload)} accessibilityLabel={`Add ${ml} ml water`} hitSlop={{ top: 8, bottom: 8 }}
                style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, borderWidth: 1, borderColor: c.border }}>
                <T v="small" color={c.text}>{`+${ml}`}</T>
              </Press>
            ))}
            <ReminderBell kind="water" size={18} />
          </Row>
          <Bar value={water} max={goals.waterMl} color={c.protein} />
        </Card>

        <Details logs={logs} fibre={tot.fibre} />
      </Screen>

      <EditLogSheet log={editing} onRestored={reload} onClose={(changed) => { setEditing(null); if (changed) reload(); }} />
      <ActionSheet isOpen={!!menuFor} onClose={() => setMenuFor(null)} title={menuFor?.name} actions={menuFor ? [
        { label: 'Edit amount or meal', icon: <Icon name="create-outline" size={18} />, onPress: () => { const l = menuFor; setMenuFor(null); setEditing(l); } },
        { label: 'Log again', icon: <Icon name="repeat" size={18} />, onPress: async () => { const l = menuFor; setMenuFor(null); await logAgain(l, l.meal, day); reload(); } },
        { label: 'Delete', variant: 'destructive', icon: <Icon name="trash-outline" size={18} color={c.danger} />, onPress: () => { const l = menuFor; setMenuFor(null); del(l); } },
      ] : []} />
      <ActionSheet isOpen={!!mealMenu} onClose={() => setMealMenu(null)} title={mealMenu ? title(mealMenu) : undefined} actions={mealMenu ? [
        { label: `Add food to ${mealMenu}`, icon: <Icon name="add" size={18} />, onPress: () => { const m = mealMenu; setMealMenu(null); add(m); } },
        { label: `Copy ${offset === 0 ? "yesterday's" : "previous day's"} ${mealMenu}`, icon: <Icon name="copy-outline" size={18} />, onPress: () => { const m = mealMenu; setMealMenu(null); copyPrev(m); } },
        { label: 'Save as meal template', icon: <Icon name="layers-outline" size={18} />, onPress: () => { const m = mealMenu; setMealMenu(null); saveTemplate(m); } },
      ] : []} />
    </>
  );
}
