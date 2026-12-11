import { Pressable, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { dayKey } from '@/database/db';
import { deleteHabit, getHabit, logMap, setArchived, setLog } from '@/database/repositories/habits';
import { addDays, bestStreak, completionRate, currentStreak, isDone, isDue, streakLabel, weekOf } from '@/features/habits/logic';
import { useQuery } from '@/hooks/useQuery';
import { Alert } from '@/components/Dialog';
import { haptic } from '@/components/motion';
import { useColors } from '@/components/theme';
import { Card, CardSection, Loading, Row, Screen, Stat, T } from '@/components/ui';
import { Button } from '@/components/nm/button';
import { HabitIcon } from '@/components/habits/HabitRow';

const WEEKS = 18;
const KIND_LABEL = { yesno: 'Daily tick', count: 'Counted', quit: 'Quit / avoid', weekly: 'Times per week' };
const DOW = ['M', '', 'W', '', 'F', '', 'S'];

/** One habit: streaks, 30-day rate, and an 18-week calendar. Tap a day to fix or backfill it. */
export default function HabitDetail() {
  const c = useColors();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, reload } = useQuery(async () => ({ h: await getHabit(id), logs: await logMap(id) }), [id]);
  if (!data) return <Loading />;
  const { h, logs } = data;
  if (!h) return <Screen><T v="muted">Habit not found.</T></Screen>;
  const today = dayKey();
  const total = [...logs.entries()].filter(([, v]) => isDone(h, v) && h.kind !== 'quit').length;
  const slips = h.kind === 'quit' ? [...logs.values()].reduce((a, v) => a + v, 0) : 0;

  const editDay = (day: string) => {
    if (day > today || day < h.start_day) return;
    const v = logs.get(day) ?? 0;
    const label = new Date(`${day}T12:00:00`).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });
    const save = async (n: number) => { haptic.tap(); await setLog(h.id, day, n); reload(); };
    if (h.kind === 'count') {
      Alert.prompt(`${h.name} · ${label}`, `How many${h.unit ? ` ${h.unit}` : ''}? (goal ${h.target})`, (t) => {
        const n = Math.max(0, Math.round(Number(t)));
        if (Number.isFinite(n)) save(n);
      });
    } else if (h.kind === 'quit') {
      Alert.alert(label, v ? `${v} slip${v > 1 ? 's' : ''} logged.` : 'Clean day.', [
        { text: 'Cancel', style: 'cancel' },
        v ? { text: 'Mark clean', onPress: () => save(0) } : { text: 'Log slip', style: 'destructive', onPress: () => save(1) },
      ]);
    } else save(v ? 0 : 1);
  };

  // weeks as columns (Mon..Sun rows), ending with this week
  const first = addDays(weekOf(today), -7 * (WEEKS - 1));
  const cell = (day: string) => {
    if (day > today || day < h.start_day) return { bg: 'transparent', border: c.line };
    const v = logs.get(day) ?? 0;
    if (h.kind === 'quit') return v ? { bg: c.danger, border: c.danger } : { bg: `${h.color}AA`, border: 'transparent' };
    if (h.kind === 'count' && v > 0 && v < h.target) return { bg: `${h.color}55`, border: 'transparent' };
    if (isDone(h, v)) return { bg: h.color, border: 'transparent' };
    return isDue(h, day) && day < today ? { bg: c.surface2, border: 'transparent' } : { bg: 'transparent', border: c.surface2 };
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: h.name }} />
      <Row gap={14}>
        <HabitIcon icon={h.icon} color={h.color} size={52} />
        <View style={{ flex: 1 }}>
          <T v="h2" numberOfLines={2}>{h.name}</T>
          <T v="small">{`${KIND_LABEL[h.kind]}${h.kind === 'count' ? ` · ${h.target}${h.unit ? ` ${h.unit}` : ''} a day` : h.kind === 'weekly' ? ` · ${h.target}× a week` : ''}${h.reminder ? ` · ⏰ ${h.reminder}` : ''}`}</T>
        </View>
      </Row>

      <Card>
        <Row style={{ flexWrap: 'wrap', rowGap: 12 }}>
          <Stat label="Current" value={streakLabel(h.kind, currentStreak(h, logs, today))} color={c.accent} />
          <Stat label="Best" value={`${bestStreak(h, logs, today)}`} />
        </Row>
        <Row style={{ flexWrap: 'wrap', rowGap: 12, marginTop: 12 }}>
          <Stat label={h.kind === 'weekly' ? 'Last 4 weeks' : 'Last 30 days'} value={`${Math.round(completionRate(h, logs, today) * 100)}%`} />
          <Stat label={h.kind === 'quit' ? 'Slips' : 'Check-ins'} value={`${h.kind === 'quit' ? slips : total}`} color={h.kind === 'quit' && slips ? c.danger : undefined} />
        </Row>
      </Card>

      <CardSection title="History" icon="calendar-outline" right={<T v="small">tap a day to edit</T>}>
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
                    accessibilityLabel={day}
                    style={{ height: 14, borderRadius: 3, backgroundColor: s.bg, borderWidth: s.border === 'transparent' ? 0 : 1, borderColor: s.border,
                      ...(day === today ? { borderWidth: 1.5, borderColor: c.text } : null) }} />
                );
              })}
            </View>
          ))}
        </Row>
      </CardSection>

      <Button variant="outline" fullWidth onPress={() => router.push({ pathname: '/habits/edit', params: { id: h.id } })} iconLeft={<Ionicons name="create-outline" size={18} color={c.text} />}>Edit habit</Button>
      <Row gap={10}>
        <View style={{ flex: 1 }}>
          <Button variant="ghost" fullWidth onPress={() => setArchived(h.id, !h.archived).then(() => router.back())}>{h.archived ? 'Restore' : 'Archive'}</Button>
        </View>
        <View style={{ flex: 1 }}>
          <Button variant="ghost" fullWidth color={c.danger} onPress={() => Alert.alert('Delete this habit?', 'Its whole history goes too. Archive keeps the history.', [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Delete', style: 'destructive', onPress: () => deleteHabit(h.id).then(() => router.back()) },
          ])}>Delete</Button>
        </View>
      </Row>
    </Screen>
  );
}
