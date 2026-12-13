import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Stack, router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { dayKey } from '@/database/db';
import { habitsWithStatus, listHabits, moveHabit, setArchived } from '@/database/repositories/habits';
import { streakLabel } from '@/features/habits/logic';
import { useQuery } from '@/hooks/useQuery';
import { useColors } from '@/components/theme';
import { Bar, Btn, Card, Loading, Row, Screen, T } from '@/components/ui';
import { EmptyState } from '@/components/nm/empty-state';
import { celebrate, haptic } from '@/components/motion';
import { HabitIcon, HabitRow } from '@/components/habits/HabitRow';

/** All habits: answer first (today's progress), one-tap check-ins, then reorder and archived habits. */
export default function Habits() {
  const c = useColors();
  const { data, reload } = useQuery(async () => {
    const [active, archived] = await Promise.all([habitsWithStatus(), listHabits(true)]);
    return { active, archived };
  });
  const [reorder, setReorder] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const today = dayKey();
  const progress = useMemo(() => {
    const doable = (data?.active ?? []).filter((h) => h.due && h.kind !== 'quit');
    return { done: doable.filter((h) => h.done).length, total: doable.length };
  }, [data]);
  if (!data) return <Loading />;

  // confetti when the last one of the day gets ticked
  const changed = async () => {
    const before = progress;
    const after = (await habitsWithStatus()).filter((h) => h.due && h.kind !== 'quit');
    if (after.length && after.every((h) => h.done) && before.done < before.total) celebrate();
    reload();
  };

  return (
    <Screen footer={data.active.length ? <Btn title="New habit" icon="add" onPress={() => router.push('/habits/edit')} style={{ flex: 1 }} /> : undefined}>
      <Stack.Screen options={{
        title: 'Habits',
        headerRight: () => data.active.length > 1 ? (
          <Pressable onPress={() => { haptic.select(); setReorder(!reorder); }} hitSlop={10}>
            <T v="small" color={c.accent} style={{ fontWeight: '700' }}>{reorder ? 'Done' : 'Reorder'}</T>
          </Pressable>
        ) : null,
      }} />

      {data.active.length === 0 ? (
        <EmptyState icon={<Ionicons name="repeat" size={36} color={c.accent} />} title="Small things, every day"
          description="Daily ticks, counts like 8 glasses of water, quit habits with clean-day streaks, or X times a week. Start with one."
          action={{ label: 'Add a habit', onPress: () => router.push('/habits/edit') }} />
      ) : (
        <>
          {progress.total > 0 && (
            <View style={{ gap: 8 }}>
              <T v="h1">{progress.done === progress.total ? 'All done today' : `${progress.done} of ${progress.total} done today`}</T>
              <Bar value={progress.done} max={progress.total} color={progress.done === progress.total ? c.good : c.accent} />
            </View>
          )}
          <Card style={{ gap: 14 }}>
            {data.active.map((h, i) => reorder ? (
              <Row key={h.id} gap={12}>
                <HabitIcon icon={h.icon} color={h.color} size={32} />
                <T style={{ flex: 1 }} numberOfLines={1}>{h.name}</T>
                <Pressable disabled={i === 0} onPress={() => { haptic.select(); moveHabit(h.id, -1).then(reload); }} hitSlop={8} accessibilityLabel={`Move ${h.name} up`}>
                  <Ionicons name="chevron-up" size={22} color={i === 0 ? c.line : c.text} />
                </Pressable>
                <Pressable disabled={i === data.active.length - 1} onPress={() => { haptic.select(); moveHabit(h.id, 1).then(reload); }} hitSlop={8} accessibilityLabel={`Move ${h.name} down`}>
                  <Ionicons name="chevron-down" size={22} color={i === data.active.length - 1 ? c.line : c.text} />
                </Pressable>
              </Row>
            ) : (
              <HabitRow key={h.id} h={h} day={today} onChange={changed}
                sub={[h.kind === 'count' || h.kind === 'weekly' ? h.progress : null, h.streak ? `🔥 ${streakLabel(h.kind, h.streak)}` : 'No streak yet', `${Math.round(h.rate * 100)}%`].filter(Boolean).join(' · ')} />
            ))}
          </Card>
        </>
      )}

      {data.archived.length > 0 && (
        <View style={{ gap: 10 }}>
          <Pressable onPress={() => { haptic.select(); setShowArchived(!showArchived); }} hitSlop={8}>
            <T v="small">{`${showArchived ? '▾' : '▸'} Archived (${data.archived.length})`}</T>
          </Pressable>
          {showArchived && (
            <Card style={{ gap: 12 }}>
              {data.archived.map((h) => (
                <Row key={h.id} gap={12}>
                  <HabitIcon icon={h.icon} color={c.muted} size={32} />
                  <T style={{ flex: 1 }} color={c.muted} numberOfLines={1}>{h.name}</T>
                  <Pressable onPress={() => { haptic.tap(); setArchived(h.id, false).then(reload); }} hitSlop={8}>
                    <T v="small" color={c.accent} style={{ fontWeight: '700' }}>Restore</T>
                  </Pressable>
                </Row>
              ))}
            </Card>
          )}
        </View>
      )}
    </Screen>
  );
}
