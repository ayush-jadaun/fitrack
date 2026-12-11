import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { dayKey } from '@/database/db';
import { completeTask, uncompleteTask, type Task } from '@/database/repositories/tasks';
import { dueLabel } from '@/features/tasks/logic';
import { useColors } from '../theme';
import { haptic } from '../motion';
import { Row, T } from '../ui';

/** P1 red, P2 orange, P3 blue, P4 grey (Todoist-style flags). */
export function priorityColor(p: number, c: ReturnType<typeof useColors>) {
  return p === 1 ? c.danger : p === 2 ? c.carbs : p === 3 ? c.protein : c.muted;
}

/** One task: tap the circle to complete (or undo), tap the row to open it. */
export function TaskRow({ task, onChange, showProject = true }: { task: Task; onChange: () => void; showProject?: boolean }) {
  const c = useColors();
  const done = !!task.done_at;
  const col = priorityColor(task.priority, c);
  const today = dayKey();
  const overdue = !done && !!task.due_day && task.due_day < today;
  const toggle = async () => {
    if (done) { haptic.tap(); await uncompleteTask(task.id); } else { haptic.success(); await completeTask(task.id); }
    onChange();
  };
  const meta = [
    task.due_day ? dueLabel(task.due_day, task.due_time, today) : null,
    task.recur ? '↻' : null,
    task.subs ? `${task.subs_done}/${task.subs}` : null,
    task.notes ? '✎' : null,
  ].filter(Boolean).join('  ·  ');
  return (
    <Pressable onPress={() => router.push({ pathname: '/tasks/[id]', params: { id: task.id } })} style={{ flexDirection: 'row', gap: 12, paddingVertical: 8 }}>
      <Pressable onPress={toggle} hitSlop={10} accessibilityLabel={done ? 'Mark not done' : 'Complete task'}
        style={{ width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: col, backgroundColor: done ? col : `${col}1F`, alignItems: 'center', justifyContent: 'center', marginTop: 1 }}>
        {done && <Ionicons name="checkmark" size={15} color={c.bg} />}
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
}
