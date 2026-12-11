import { Pressable } from 'react-native';
import { router } from 'expo-router';
import { dayKey } from '@/database/db';
import { habitsWithStatus } from '@/database/repositories/habits';
import { useQuery } from '@/hooks/useQuery';
import { celebrate } from '@/components/motion';
import { useColors } from '@/components/theme';
import { Card, Icon, Row, T } from '@/components/ui';
import { HabitRow } from './HabitRow';
import { Illustration } from '@/components/art/Illustration';

const allDone = (l: { kind: string; done: boolean }[]) => l.some((h) => h.kind !== 'quit') && l.every((h) => h.kind === 'quit' || h.done);

/** Today: habits due today with one-tap check-ins. Confetti when the day's habits are all done or a streak beats its best. */
export function HabitsTodayCard() {
  const c = useColors();
  const { data, reload } = useQuery(() => habitsWithStatus());
  if (!data) return null;
  const today = dayKey();
  if (!data.length) {
    return (
      <Card onPress={() => router.push('/habits/edit')}>
        <Row gap={10}>
          <Illustration name="habits" size={64} />
          <T style={{ flex: 1 }}>Add your first habit</T>
          <Icon name="add" color={c.muted} />
        </Row>
      </Card>
    );
  }
  const due = data.filter((h) => h.due);
  const doable = due.filter((h) => h.kind !== 'quit');
  const done = doable.filter((h) => h.done).length;

  const changed = (id: string) => async () => {
    const before = data.find((h) => h.id === id);
    const after = await habitsWithStatus();
    const now = after.find((h) => h.id === id);
    const todays = after.filter((h) => h.due);
    if ((allDone(todays) && !allDone(due)) || (before && now && now.streak > before.best && now.kind !== 'quit')) celebrate();
    reload();
  };

  return (
    <Card style={{ gap: 12 }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Row gap={8}><Icon name="repeat" size={18} color={c.accent} /><T v="h3">Habits</T></Row>
        <T v="small" color={done === doable.length && doable.length ? c.good : c.muted} style={{ fontWeight: '700' }}>
          {doable.length ? `${done}/${doable.length} today` : ''}
        </T>
      </Row>
      {due.length ? due.map((h) => <HabitRow key={h.id} h={h} day={today} onChange={changed(h.id)} />) : <T v="small">Nothing due today.</T>}
      <Pressable onPress={() => router.push('/habits')} hitSlop={8} style={{ alignSelf: 'flex-end' }}>
        <T v="small" color={c.accent} style={{ fontWeight: '700' }}>All habits ›</T>
      </Pressable>
    </Card>
  );
}
