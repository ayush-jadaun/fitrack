import { memo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withSpring } from 'react-native-reanimated';
import { dayKey } from '@/database/db';
import { completeTask, deleteTask, moveTask, uncompleteTask, type Task } from '@/database/repositories/tasks';
import { addDays, dueLabel } from '@/features/tasks/logic';
import { useColors } from '../theme';
import { haptic } from '../motion';
import { toast } from '../undo';
import { Row, T } from '../ui';
import { ActionSheet } from '../nm/action-sheet';

/** P1 red, P2 orange, P3 blue, P4 grey (Todoist-style flags). */
export function priorityColor(p: number, c: ReturnType<typeof useColors>) {
  return p === 1 ? c.danger : p === 2 ? c.carbs : p === 3 ? c.protein : c.muted;
}

/** Complete a task now, Undo in the toast (alsoUndo reverses extras such as the close summary). */
export async function finishTask(task: Pick<Task, 'id' | 'title' | 'recur'>, after: () => void, alsoUndo?: () => Promise<unknown>) {
  haptic.success();
  const undo = await completeTask(task.id);
  after();
  toast(task.recur ? `Done · next one scheduled` : `Completed "${task.title}"`, async () => { await undo(); await alsoUndo?.(); after(); });
}

/** Delete a task now, Undo in the toast. */
export async function removeTask(task: Pick<Task, 'id' | 'title'>, after: () => void) {
  haptic.heavy();
  const undo = await deleteTask(task.id);
  after();
  toast(`Deleted "${task.title}"`, async () => { await undo(); after(); });
}

/** One task: tap the circle to complete (Undo in the toast), tap the row to open it, hold for row actions. */
export const TaskRow = memo(function TaskRow({ task, onChange, onLongPress, showProject = true }: {
  task: Task; onChange: () => void; onLongPress?: (t: Task) => void; showProject?: boolean;
}) {
  const c = useColors();
  const done = !!task.done_at;
  const col = priorityColor(task.priority, c);
  const today = dayKey();
  const overdue = !done && !!task.due_day && task.due_day < today;
  const pop = useSharedValue(1);
  const popStyle = useAnimatedStyle(() => ({ transform: [{ scale: pop.value }] }));
  const toggle = async () => {
    if (done) { haptic.tap(); await uncompleteTask(task.id); onChange(); return; }
    pop.set(withSequence(withSpring(1.3, { damping: 8, stiffness: 400 }), withSpring(1)));
    await finishTask(task, onChange);
  };
  const meta = [
    task.due_day ? dueLabel(task.due_day, task.due_time, today) : null,
    task.recur ? '↻' : null,
    task.subs ? `${task.subs_done}/${task.subs}` : null,
    task.notes ? '✎' : null,
  ].filter(Boolean).join('  ·  ');
  return (
    <Pressable onPress={() => router.push({ pathname: '/tasks/[id]', params: { id: task.id } })} onLongPress={onLongPress ? () => onLongPress(task) : undefined}
      style={({ pressed }) => ({ flexDirection: 'row', gap: 12, paddingVertical: 8, opacity: pressed ? 0.7 : 1 })}>
      <Pressable onPress={toggle} hitSlop={10} accessibilityLabel={done ? 'Mark not done' : 'Complete task'}>
        <Animated.View style={[{ width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: col, backgroundColor: done ? col : `${col}1F`, alignItems: 'center', justifyContent: 'center', marginTop: 1 }, popStyle]}>
          {done && <Ionicons name="checkmark" size={15} color={c.bg} />}
        </Animated.View>
      </Pressable>
      <View style={{ flex: 1, gap: 2 }}>
        <T color={done ? c.muted : c.text} style={done ? { textDecorationLine: 'line-through' } : undefined} numberOfLines={2}>{task.title}</T>
        {(meta || (showProject && task.project_name)) ? (
          <Row gap={8}>
            {meta ? <T v="small" color={overdue ? c.danger : c.muted}>{meta}</T> : null}
            {showProject && task.project_name ? (
              <Row gap={4}>
                <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: task.project_color ?? c.muted }} />
                <T v="small">{task.project_name}</T>
              </Row>
            ) : null}
          </Row>
        ) : null}
      </View>
    </Pressable>
  );
});

/** Hold-a-row menu for task lists: Complete, Tomorrow, Delete (all with Undo). Render `sheet` once per screen. */
export function useTaskActions(after: () => void) {
  const [t, setT] = useState<Task | null>(null);
  const open = (x: Task) => { haptic.select(); setT(x); };
  const tomorrow = addDays(dayKey(), 1);
  const sheet = (
    <ActionSheet isOpen={!!t} onClose={() => setT(null)} title={t?.title}
      actions={t ? [
        ...(t.done_at ? [] : [{ label: t.recur ? 'Done (next one)' : 'Complete', onPress: () => finishTask(t, after) }]),
        ...(t.done_at || t.due_day === tomorrow ? [] : [{
          label: 'Move to tomorrow', onPress: async () => {
            haptic.tap();
            const undo = await moveTask(t.id, tomorrow);
            after();
            toast('Moved to tomorrow', async () => { await undo(); after(); });
          },
        }]),
        { label: 'Delete', variant: 'destructive' as const, onPress: () => removeTask(t, after) },
      ] : []} />
  );
  return { open, sheet };
}
