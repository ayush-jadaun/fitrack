import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { dayKey } from '@/database/db';
import { deleteHabit, freezeDay, getHabit, logMap, setArchived, setLog } from '@/database/repositories/habits';
import {
  FROZEN, addDays, bestStreak, canFreeze, completionRate, currentStreak, freezesLeft, isDone, isDue, streakLabel, weekOf,
} from '@/features/habits/logic';
import { reloadAllQueries, useQuery } from '@/hooks/useQuery';
import { Alert } from '@/components/Dialog';
import { haptic } from '@/components/motion';
import { toast } from '@/components/undo';
import { useColors } from '@/components/theme';
import { CardSection, Loading, Row, Screen, T } from '@/components/ui';
import { ActionSheet } from '@/components/nm/action-sheet';
import type { ActionSheetAction } from '@/components/nm/action-sheet.types';
import { HabitIcon, habitLogged } from '@/components/habits/HabitRow';

const WEEKS = 18;
const KIND_LABEL = { yesno: 'Daily tick', count: 'Counted', quit: 'Quit / avoid', weekly: 'Times per week' };
const DOW = ['M', '', 'W', '', 'F', '', 'S'];
const ICE = '#7DD3FC';
const fmt = (day: string) => new Date(`${day}T12:00:00`).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });

/** One habit: the streak first, then an 18-week calendar. Tap a day to fix, backfill or freeze it (one freeze a week). */
export default function HabitDetail() {
  const c = useColors();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, reload } = useQuery(async () => {
    const [h, logs] = await Promise.all([getHabit(id), logMap(id)]);
    return { h, logs };
  }, [id]);
  const [sheet, setSheet] = useState<{ title: string; message?: string; actions: ActionSheetAction[] } | null>(null);
  const today = dayKey();
  const stats = useMemo(() => {
    if (!data?.h) return null;
    const { h, logs } = data;
    const vals = [...logs.values()];
    return {
      streak: currentStreak(h, logs, today), best: bestStreak(h, logs, today), rate: completionRate(h, logs, today),
      total: h.kind === 'quit' ? 0 : [...logs.values()].filter((v) => isDone(h, v)).length,
      slips: h.kind === 'quit' ? vals.reduce((a, v) => a + Math.max(0, v), 0) : 0,
      freezes: h.kind === 'yesno' || h.kind === 'count' ? freezesLeft(logs, today) : null,
    };
  }, [data, today]);
  if (!data || !stats) return data && !data.h ? <Screen><T v="muted">Habit not found.</T></Screen> : <Loading />;
  const { h, logs } = data as { h: NonNullable<typeof data.h>; logs: typeof data.logs };

  const save = async (day: string, n: number) => {
    if (n >= 1 && day === today && !isDone(h, logs.get(day))) haptic.success(); else haptic.tap();
    await setLog(h.id, day, n); reload(); habitLogged();
  };
  const freeze = async (day: string) => {
    haptic.success();
    await freezeDay(h.id, day);
    reload(); habitLogged();
    toast(`${fmt(day)} frozen · streak kept`, async () => { await setLog(h.id, day, 0); reload(); habitLogged(); });
  };
  const askCount = (day: string) => Alert.prompt(`${h.name} · ${fmt(day)}`, `How many${h.unit ? ` ${h.unit}` : ''}? (goal ${h.target})`, (t) => {
    const n = Math.max(0, Math.round(Number(t)));
    if (Number.isFinite(n)) save(day, n);
  });

  const editDay = (day: string) => {
    if (day > today || day < h.start_day) return;
    const v = logs.get(day) ?? 0;
    const label = fmt(day);
    if (v === FROZEN) {
      return setSheet({ title: `${label} · frozen`, message: 'The freeze keeps your streak going over this day.', actions: [
        { label: h.kind === 'count' ? 'Enter count instead' : 'Mark done instead', onPress: () => (h.kind === 'count' ? askCount(day) : save(day, 1)) },
        { label: 'Remove freeze', variant: 'destructive', onPress: () => save(day, 0) },
      ] });
    }
    if (h.kind === 'quit') {
      return setSheet({ title: label, message: v ? `${v} slip${v > 1 ? 's' : ''} logged.` : 'Clean day.', actions: [
        v ? { label: 'Mark clean', onPress: () => save(day, 0) } : { label: 'Log a slip', variant: 'destructive', onPress: () => save(day, 1) },
      ] });
    }
    if (canFreeze(h, logs, day, today)) {
      return setSheet({ title: label, message: 'Missed. Use this week’s freeze to keep the streak going?', actions: [
        { label: 'Use freeze ❄︎', onPress: () => freeze(day) },
        { label: h.kind === 'count' ? 'Enter count' : 'I did it (mark done)', onPress: () => (h.kind === 'count' ? askCount(day) : save(day, 1)) },
      ] });
    }
    if (h.kind === 'count') return askCount(day);
    save(day, v ? 0 : 1);
  };

  const more = () => setSheet({ title: h.name, actions: [
    { label: h.archived ? 'Restore' : 'Archive', onPress: async () => {
      haptic.tap();
      await setArchived(h.id, !h.archived);
      router.back();
      if (!h.archived) toast(`Archived ${h.name}`, async () => { await setArchived(h.id, false); reloadAllQueries(); });
    } },
    { label: 'Delete', variant: 'destructive', onPress: async () => {
      haptic.heavy();
      const undo = await deleteHabit(h.id);
      router.back();
      toast(`Deleted ${h.name}`, async () => { await undo(); reloadAllQueries(); });
    } },
  ] });

  // weeks as columns (Mon..Sun rows), ending with this week
  const first = addDays(weekOf(today), -7 * (WEEKS - 1));
  const cell = (day: string) => {
    if (day > today || day < h.start_day) return { bg: 'transparent', border: c.line };
    const v = logs.get(day) ?? 0;
    if (v === FROZEN) return { bg: ICE, border: 'transparent' };
    if (h.kind === 'quit') return v ? { bg: c.danger, border: c.danger } : { bg: `${h.color}AA`, border: 'transparent' };
    if (h.kind === 'count' && v > 0 && v < h.target) return { bg: `${h.color}55`, border: 'transparent' };
    if (isDone(h, v)) return { bg: h.color, border: 'transparent' };
    return isDue(h, day) && day < today ? { bg: c.surface2, border: 'transparent' } : { bg: 'transparent', border: c.surface2 };
  };
  const secondary = [
    `best ${stats.best}`,
    `${Math.round(stats.rate * 100)}% ${h.kind === 'weekly' ? 'last 4 weeks' : 'last 30 days'}`,
    h.kind === 'quit' ? `${stats.slips} slip${stats.slips === 1 ? '' : 's'}` : `${stats.total} check-ins`,
  ].join(' · ');

  return (
    <Screen>
      <Stack.Screen options={{
        title: h.name,
        headerRight: () => (
          <Row gap={18}>
            <Pressable onPress={() => router.push({ pathname: '/habits/edit', params: { id: h.id } })} hitSlop={12} accessibilityLabel="Edit habit">
              <Ionicons name="create-outline" size={22} color={c.accent} />
            </Pressable>
            <Pressable onPress={() => { haptic.select(); more(); }} hitSlop={12} accessibilityLabel="Archive or delete">
              <Ionicons name="ellipsis-horizontal" size={22} color={c.accent} />
            </Pressable>
          </Row>
        ),
      }} />

      {/* the answer: the current streak */}
      <Row gap={14}>
        <HabitIcon icon={h.icon} color={h.color} size={52} />
        <View style={{ flex: 1 }}>
          <T v="big" color={stats.streak ? c.accent : c.text}>{stats.streak ? `🔥 ${streakLabel(h.kind, stats.streak)}` : 'No streak yet'}</T>
          <T v="small">{secondary}</T>
        </View>
      </Row>
      <T v="small">{`${KIND_LABEL[h.kind]}${h.kind === 'count' ? ` · ${h.target}${h.unit ? ` ${h.unit}` : ''} a day` : h.kind === 'weekly' ? ` · ${h.target}× a week` : ''}${h.reminder ? ` · ⏰ ${h.reminder}` : ''}`}</T>

      <CardSection title="History" icon="calendar-outline" right={<T v="small">tap a day</T>}>
        <Row gap={4} style={{ alignItems: 'flex-start' }}>
          <View style={{ gap: 4 }}>
            {DOW.map((d, i) => <View key={i} style={{ height: 14, justifyContent: 'center' }}><T v="small" style={{ fontSize: 9 }}>{d}</T></View>)}
          </View>
          {Array.from({ length: WEEKS }, (_, w) => (
            <View key={w} style={{ gap: 4, flex: 1 }}>
              {Array.from({ length: 7 }, (_, r) => {
                const day = addDays(first, w * 7 + r);
                const s = cell(day);
                return (
                  <Pressable key={r} onPress={() => editDay(day)} disabled={day > today || day < h.start_day}
                    accessibilityLabel={`${fmt(day)}${logs.get(day) === FROZEN ? ', frozen' : ''}`}
                    style={{ height: 14, borderRadius: 3, backgroundColor: s.bg, borderWidth: s.border === 'transparent' ? 0 : 1, borderColor: s.border,
                      ...(day === today ? { borderWidth: 1.5, borderColor: c.text } : null) }} />
                );
              })}
            </View>
          ))}
        </Row>
        {stats.freezes != null && (
          <Row gap={6}>
            <View style={{ width: 10, height: 10, borderRadius: 2, backgroundColor: ICE }} />
            <T v="small">{stats.freezes ? 'Frozen day · 1 freeze left this week: tap a missed day to use it' : 'Frozen day · this week’s freeze is used'}</T>
          </Row>
        )}
      </CardSection>

      <ActionSheet isOpen={!!sheet} onClose={() => setSheet(null)} title={sheet?.title} message={sheet?.message} actions={sheet?.actions ?? []} />
    </Screen>
  );
}
