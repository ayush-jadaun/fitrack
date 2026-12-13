import { useState } from 'react';
import { Pressable } from 'react-native';
import { router } from 'expo-router';
import { dayKey } from '@/database/db';
import { openTasks } from '@/database/repositories/tasks';
import { groupToday } from '@/features/tasks/logic';
import { useQuery } from '@/hooks/useQuery';
import { useColors } from '../theme';
import { Card, Icon, Row, T } from '../ui';
import { TaskRow, useTaskActions } from './TaskRow';
import { QuickAddTask } from './QuickAddTask';
import { Illustration } from '../art/Illustration';
import { haptic } from '../motion';

/** Today screen: overdue + today's top 5 by priority, tick to complete, quick add (defaults to today). */
export function TasksTodayCard() {
  const c = useColors();
  const { data, reload } = useQuery(openTasks);
  const [adding, setAdding] = useState(false);
  const actions = useTaskActions(reload);
  if (!data) return null;
  const today = dayKey();
  const { overdue, today: due } = groupToday(data, today);
  const list = [...overdue, ...due];
  return (
    <Card style={{ gap: 6 }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Pressable onPress={() => router.push('/tasks')} hitSlop={6}>
          <Row gap={8}>
            <Icon name="checkbox" size={18} color={c.accent} />
            <T v="h3">Tasks</T>
            {list.length > 0 && <T v="small" color={overdue.length ? c.danger : c.muted}>{overdue.length ? `${list.length} · ${overdue.length} overdue` : `${list.length} today`}</T>}
          </Row>
        </Pressable>
        <Pressable onPress={() => { haptic.select(); setAdding(!adding); }} hitSlop={12} accessibilityLabel={adding ? 'Close quick add' : 'Add task'}>
          <Icon name={adding ? 'close' : 'add'} size={22} color={c.accent} />
        </Pressable>
      </Row>
      {adding && <QuickAddTask onAdded={reload} defaultDay={today} placeholder='e.g. "Assignment 6pm p1"' autoFocus />}
      {list.length === 0 && !adding && (
        <Row gap={10}>
          <Illustration name="tasks" size={64} />
          <T v="small" style={{ flex: 1 }}>Nothing due today. Tap + to add something.</T>
        </Row>
      )}
      {list.slice(0, 5).map((t) => <TaskRow key={t.id} task={t} onChange={reload} onLongPress={actions.open} />)}
      {list.length > 5 && (
        <Pressable onPress={() => router.push('/tasks')} hitSlop={6}><T v="small" color={c.accent}>{`+${list.length - 5} more ›`}</T></Pressable>
      )}
      {actions.sheet}
    </Card>
  );
}
