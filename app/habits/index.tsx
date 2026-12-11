import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Stack, router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { dayKey } from '@/database/db';
import { habitsWithStatus, listHabits, moveHabit, setArchived } from '@/database/repositories/habits';
import { streakLabel } from '@/features/habits/logic';
import { useQuery } from '@/hooks/useQuery';
import { useColors } from '@/components/theme';
import { Card, Loading, Row, Screen, T } from '@/components/ui';
import { Button } from '@/components/nm/button';
import { EmptyState } from '@/components/nm/empty-state';
import { HabitIcon, HabitRow } from '@/components/habits/HabitRow';

/** All habits: today's check-in, streak, best and 30-day rate. Reorder and archived habits live here too. */
export default function Habits() {
  const c = useColors();
  const { data, reload } = useQuery(async () => ({ active: await habitsWithStatus(), archived: await listHabits(true) }));
  const [reorder, setReorder] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  if (!data) return <Loading />;
  const today = dayKey();

  return (
    <Screen>
      <Stack.Screen options={{
        title: 'Habits',
        headerRight: () => data.active.length > 1 ? (
          <Pressable onPress={() => setReorder(!reorder)} hitSlop={10}>
            <T v="small" color={c.accent} style={{ fontWeight: '700' }}>{reorder ? 'Done' : 'Reorder'}</T>
          </Pressable>
        ) : null,
      }} />

      {data.active.length === 0 ? (
        <EmptyState icon={<Ionicons name="repeat" size={36} color={c.accent} />} title="No habits yet"
          description="Daily ticks, counts like 8 glasses of water, quit habits with clean-day streaks, or X times a week."
          action={{ label: 'Add a habit', onPress: () => router.push('/habits/edit') }} />
      ) : (
        <Card style={{ gap: 14 }}>
          {data.active.map((h, i) => reorder ? (
            <Row key={h.id} gap={12}>
              <HabitIcon icon={h.icon} color={h.color} size={32} />
              <T style={{ flex: 1 }} numberOfLines={1}>{h.name}</T>
              <Pressable disabled={i === 0} onPress={() => moveHabit(h.id, -1).then(reload)} hitSlop={8} accessibilityLabel={`Move ${h.name} up`}>
                <Ionicons name="chevron-up" size={22} color={i === 0 ? c.line : c.text} />
              </Pressable>
              <Pressable disabled={i === data.active.length - 1} onPress={() => moveHabit(h.id, 1).then(reload)} hitSlop={8} accessibilityLabel={`Move ${h.name} down`}>
                <Ionicons name="chevron-down" size={22} color={i === data.active.length - 1 ? c.line : c.text} />
              </Pressable>
            </Row>
          ) : (
            <HabitRow key={h.id} h={h} day={today} onChange={reload}
              sub={[h.streak ? `🔥 ${streakLabel(h.kind, h.streak)}` : 'No streak yet', `best ${h.best}`, `${Math.round(h.rate * 100)}% · 30 days`].join(' · ')} />
          ))}
        </Card>
      )}

      {data.active.length > 0 && (
        <Button size="lg" fullWidth onPress={() => router.push('/habits/edit')} iconLeft={<Ionicons name="add" size={20} color={c.accentText} />}>New habit</Button>
      )}

      {data.archived.length > 0 && (
        <View style={{ gap: 10 }}>
          <Pressable onPress={() => setShowArchived(!showArchived)} hitSlop={8}>
            <T v="small">{`${showArchived ? '▾' : '▸'} Archived (${data.archived.length})`}</T>
          </Pressable>
          {showArchived && data.archived.map((h) => (
            <Card key={h.id}>
              <Row gap={12}>
                <HabitIcon icon={h.icon} color={c.muted} size={32} />
                <T style={{ flex: 1 }} color={c.muted} numberOfLines={1}>{h.name}</T>
                <Pressable onPress={() => setArchived(h.id, false).then(reload)} hitSlop={8}>
                  <T v="small" color={c.accent} style={{ fontWeight: '700' }}>Restore</T>
                </Pressable>
              </Row>
            </Card>
          ))}
        </View>
      )}
    </Screen>
  );
}
