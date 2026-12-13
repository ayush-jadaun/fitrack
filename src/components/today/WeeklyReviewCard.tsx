import { memo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { dayKey } from '@/database/db';
import { dismissReview, reviewDismissedKey, weeklyReview } from '@/database/repositories/review';
import { diffLabel, pctChange, reviewWeek, showReview } from '@/features/today/review';
import { fmtINR } from '@/features/money/money';
import { useQuery } from '@/hooks/useQuery';
import { useColors } from '../theme';
import { haptic } from '../motion';
import { toast } from '../undo';
import { Card, Press, T } from '../ui';

const short = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString([], { day: 'numeric', month: 'short' });

/** One line: the number first, what it is, and how it moved vs last week. Taps through to the module. */
function Line({ value, label, delta, tone, href, last }: { value: string; label: string; delta?: string; tone?: string; href: Href; last?: boolean }) {
  const c = useColors();
  return (
    <Press onPress={() => router.push(href)} accessibilityLabel={`${value} ${label}${delta ? `, ${delta}` : ''}`}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44, borderBottomWidth: last ? 0 : 1, borderColor: c.line }}>
      <T v="h2" style={{ minWidth: 76, fontVariant: ['tabular-nums'] }} numberOfLines={1}>{value}</T>
      <T v="muted" numberOfLines={1} style={{ flex: 1 }}>{label}</T>
      {delta ? <T v="small" color={tone}>{delta}</T> : null}
      <Ionicons name="chevron-forward" size={14} color={c.muted} />
    </Press>
  );
}

/** Sunday (and Monday until dismissed): last week in five numbers. */
export const WeeklyReviewCard = memo(function WeeklyReviewCard() {
  const c = useColors();
  const [hidden, setHidden] = useState(false);
  const { data, reload } = useQuery(async () => {
    const today = dayKey();
    const w = reviewWeek(today);
    if (!w || !showReview(today, await reviewDismissedKey())) return null;
    return { w, r: await weeklyReview(w) };
  });
  if (!data || hidden) return null;
  const { w, r } = data;
  const spentPct = pctChange(r.spent, r.prevSpent);
  const rows = [
    { value: `${r.workouts}`, label: r.workouts === 1 ? 'workout' : 'workouts', delta: `${diffLabel(r.workouts, r.prevWorkouts)} vs last wk`,
      tone: r.workouts >= r.prevWorkouts ? c.good : c.muted, href: '/fitness' as Href },
    { value: fmtINR(r.spent, { compact: true }), label: 'spent', delta: spentPct == null ? undefined : `${spentPct > 0 ? '+' : spentPct < 0 ? '−' : ''}${Math.abs(spentPct)}%`,
      tone: spentPct != null && spentPct > 10 ? c.warn : c.good, href: '/money' as Href },
    r.habitPct != null && { value: `${r.habitPct}%`, label: 'habits kept', href: '/habits' as Href, tone: undefined, delta: undefined },
    { value: `${r.tasksDone}`, label: r.tasksDone === 1 ? 'task closed' : 'tasks closed', delta: `${diffLabel(r.tasksDone, r.prevTasksDone)} vs last wk`,
      tone: c.muted, href: '/tasks' as Href },
    r.lowest && { value: `${Math.round(r.lowest.pct)}%`, label: r.lowest.name, delta: 'lowest', tone: c.warn,
      href: { pathname: '/attendance/subject', params: { id: r.lowest.id } } as Href },
  ].filter((x): x is Exclude<typeof x, false | null> => !!x);

  const dismiss = async () => {
    haptic.tap();
    setHidden(true);
    await dismissReview(w.key);
    toast('Weekly review hidden', async () => { await dismissReview(''); setHidden(false); reload(); });
  };

  return (
    <Card style={{ gap: 2 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
          <Ionicons name="calendar-clear" size={18} color={c.accent} />
          <T v="h3">Your week</T>
          <T v="small" numberOfLines={1} style={{ flexShrink: 1 }}>{`${short(w.start)} – ${short(w.end)}`}</T>
        </View>
        <Pressable onPress={dismiss} hitSlop={14} accessibilityRole="button" accessibilityLabel="Dismiss weekly review">
          <Ionicons name="close" size={20} color={c.muted} />
        </Pressable>
      </View>
      {rows.map((x, i) => <Line key={i} {...x} last={i === rows.length - 1} />)}
    </Card>
  );
});
