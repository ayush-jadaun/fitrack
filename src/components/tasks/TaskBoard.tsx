import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { FlatList, Keyboard, Pressable, ScrollView, TextInput, View, useWindowDimensions } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { dayKey } from '@/database/db';
import { addTask, applyDrop, deleteTask, ensureProject, getTaskPref, setTaskPref, type Project, type Task } from '@/database/repositories/tasks';
import { boardColumns, dropInto, dueLabel, parseQuickAdd, validTitle, type Column, type GroupBy } from '@/features/tasks/logic';
import { useColors } from '../theme';
import { haptic } from '../motion';
import { toast } from '../undo';
import { Press, Row, Segmented, T } from '../ui';
import { ActionSheet } from '../nm/action-sheet';
import { finishTask, priorityColor } from './TaskRow';

export type Layout = 'list' | 'board';
const GROUPS: { key: GroupBy; label: string }[] = [
  { key: 'stage', label: 'Stage' }, { key: 'priority', label: 'Priority' }, { key: 'due', label: 'Due' }, { key: 'project', label: 'List' },
];

/** List/Board choice and board grouping, remembered per screen (`key`, e.g. 'tab' or a list id). */
export function useTaskLayout(key: string) {
  const [layout, setLayout] = useState<Layout>('list');
  const [group, setGroup] = useState<GroupBy>('stage');
  useEffect(() => {
    getTaskPref(`layout.${key}`).then((v) => { if (v === 'board') setLayout('board'); });
    getTaskPref(`group.${key}`).then((v) => { if (v) setGroup(v as GroupBy); });
  }, [key]);
  return {
    layout, group,
    setLayout: (l: Layout) => { haptic.select(); setLayout(l); setTaskPref(`layout.${key}`, l); },
    setGroup: (g: GroupBy) => { haptic.select(); setGroup(g); setTaskPref(`group.${key}`, g); },
  };
}

/** Header controls: List | Board, plus "Group by" while on the board. */
export function LayoutToggle({ l, projectGrouping = true }: { l: ReturnType<typeof useTaskLayout>; projectGrouping?: boolean }) {
  const c = useColors();
  const [open, setOpen] = useState(false);
  const groups = GROUPS.filter((g) => projectGrouping || g.key !== 'project');
  return (
    <Row gap={8}>
      {l.layout === 'board' && (
        <Press onPress={() => setOpen(true)} hitSlop={4} accessibilityLabel="Group the board by"
          style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 12, height: 40, borderRadius: 10, backgroundColor: c.surface }}>
          <Ionicons name="options-outline" size={16} color={c.accent} />
          <T v="small" color={c.text}>{GROUPS.find((g) => g.key === l.group)?.label ?? 'Stage'}</T>
        </Press>
      )}
      <Press onPress={() => l.setLayout(l.layout === 'board' ? 'list' : 'board')} hitSlop={6}
        accessibilityLabel={l.layout === 'board' ? 'Show as list' : 'Show as board'}
        style={{ width: 40, height: 40, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: c.surface }}>
        <Ionicons name={l.layout === 'board' ? 'list-outline' : 'grid-outline'} size={18} color={c.accent} />
      </Press>
      <ActionSheet isOpen={open} onClose={() => setOpen(false)} title="Group by"
        actions={groups.map((g) => ({ label: `${g.label}${g.key === l.group ? '  ✓' : ''}`, onPress: () => l.setGroup(g.key) }))} />
    </Row>
  );
}

/**
 * Kanban board: columns paged horizontally at ~85% width so the next one peeks in. Tap a card to open it,
 * tap its ring to complete it, hold it to move it to another column (Undo in the toast). "+" adds into a column.
 */
export function TaskBoard({ tasks, by, projects, projectId, onChange }: {
  tasks: Task[]; by: GroupBy; projects: Project[]; projectId?: string | null; onChange: () => void;
}) {
  const { width } = useWindowDimensions();
  const [h, setH] = useState(0);
  const [moving, setMoving] = useState<{ t: Task; from: string } | null>(null);
  const today = dayKey();
  const cols = useMemo(() => boardColumns(tasks, by, today, projects), [tasks, by, today, projects]);
  const colW = Math.round(width * 0.85);

  const move = useCallback(async (t: Task, key: string) => {
    const drop = dropInto(by, key, today);
    if (!drop) return;
    if ('complete' in drop) return finishTask(t, onChange);
    haptic.select();
    const undo = await applyDrop(t, drop);
    onChange();
    toast(`Moved to ${cols.find((c) => c.key === key)?.title ?? key}`, async () => { await undo(); onChange(); });
  }, [by, today, cols, onChange]);
  const hold = useCallback((t: Task, from: string) => { haptic.select(); setMoving({ t, from }); }, []);

  const targets = moving ? cols.filter((c) => c.key !== moving.from && dropInto(by, c.key, today)) : [];
  return (
    <View style={{ flex: 1 }} onLayout={(e) => setH(e.nativeEvent.layout.height)}>
      {h > 0 && (
        <FlatList horizontal data={cols} keyExtractor={(c) => c.key} showsHorizontalScrollIndicator={false}
          snapToInterval={colW + 12} decelerationRate="fast" contentContainerStyle={{ paddingHorizontal: 16, gap: 12 }}
          renderItem={({ item }) => (
            <BoardColumn col={item} width={colW} height={h} by={by} projectId={projectId} onChange={onChange} onHold={hold} />
          )} />
      )}
      <ActionSheet isOpen={!!moving} onClose={() => setMoving(null)} title={moving ? `Move "${moving.t.title}" to…` : undefined}
        actions={moving ? targets.map((c) => ({ label: c.title, onPress: () => move(moving.t, c.key) })) : []} />
    </View>
  );
}

const BoardColumn = memo(function BoardColumn({ col, width, height, by, projectId, onChange, onHold }: {
  col: Column<Task>; width: number; height: number; by: GroupBy; projectId?: string | null; onChange: () => void; onHold: (t: Task, from: string) => void;
}) {
  const c = useColors();
  const [text, setText] = useState('');
  const today = dayKey();
  const canAdd = col.key !== 'done' && col.key !== 'overdue';

  const add = async () => {
    const q = text.trim() ? parseQuickAdd(text, new Date()) : null;
    if (!q || !validTitle(q.title)) {
      Keyboard.dismiss();
      if (text.trim()) { haptic.error(); toast('Add a name for the task'); }
      return;
    }
    const drop = dropInto(by, col.key, today);
    const set = drop && !('complete' in drop) ? drop.set : {};
    const due_day = set.due_day !== undefined ? set.due_day : q.due_day ?? null;
    const id = await addTask({
      title: q.title, priority: set.priority ?? q.priority ?? 4, due_day, due_time: q.due_time ?? null, recur: q.recur ?? null,
      project_id: set.project_id !== undefined ? set.project_id : q.project ? await ensureProject(q.project) : projectId ?? null,
      stage: set.stage ?? null, reminds: due_day ? [0] : [],
    });
    haptic.success();
    setText('');
    onChange();
    toast(`Added "${q.title}"`, async () => { await deleteTask(id); onChange(); });
  };

  return (
    <View style={{ width, height, backgroundColor: c.surface, borderRadius: 18, borderWidth: 1, borderColor: c.line, padding: 12, gap: 8 }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <T v="h3" color={col.key === 'overdue' && col.tasks.length ? c.danger : c.text}>{col.title}</T>
        <T v="small">{`${col.tasks.length}`}</T>
      </Row>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: 8, paddingBottom: 8 }} showsVerticalScrollIndicator={false}>
        {col.tasks.map((t) => <BoardCard key={t.id} t={t} onChange={onChange} onHold={() => onHold(t, col.key)} />)}
        {col.tasks.length === 0 && <T v="small" style={{ paddingVertical: 12, textAlign: 'center' }}>{col.key === 'done' ? 'Finished tasks land here.' : 'Nothing here. Hold a card elsewhere to move it in.'}</T>}
      </ScrollView>
      {canAdd && (
        <Row gap={6} style={{ borderTopWidth: 1, borderColor: c.line, paddingTop: 6 }}>
          <Ionicons name="add" size={18} color={c.accent} />
          <TextInput value={text} onChangeText={setText} onSubmitEditing={add} submitBehavior="submit" returnKeyType="done"
            placeholder={`Add to ${col.title}`} placeholderTextColor={c.muted} style={{ flex: 1, color: c.text, fontSize: 14, paddingVertical: 8 }} />
          {text.trim() ? <Pressable onPress={add} hitSlop={8} accessibilityLabel="Add task"><Ionicons name="arrow-up-circle" size={26} color={c.accent} /></Pressable> : null}
        </Row>
      )}
    </View>
  );
});

const BoardCard = memo(function BoardCard({ t, onChange, onHold }: { t: Task; onChange: () => void; onHold: () => void }) {
  const c = useColors();
  const col = priorityColor(t.priority, c);
  const today = dayKey();
  const done = !!t.done_at;
  const overdue = !done && !!t.due_day && t.due_day < today;
  return (
    <Press onPress={() => router.push({ pathname: '/tasks/[id]', params: { id: t.id } })} onLongPress={onHold} haptics={false} delayLongPress={300}
      style={{ backgroundColor: c.bg, borderRadius: 14, borderWidth: 1, borderColor: c.line, padding: 12, gap: 6 }}>
      <Row gap={10} style={{ alignItems: 'flex-start' }}>
        <Pressable onPress={() => !done && finishTask(t, onChange)} disabled={done} hitSlop={10} accessibilityLabel={done ? 'Completed' : 'Complete task'}
          style={{ width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: col, backgroundColor: done ? col : 'transparent', marginTop: 1, alignItems: 'center', justifyContent: 'center' }}>
          {done && <Ionicons name="checkmark" size={12} color={c.bg} />}
        </Pressable>
        <T style={done ? { flex: 1, textDecorationLine: 'line-through', color: c.muted } : { flex: 1 }} numberOfLines={3}>{t.title}</T>
      </Row>
      {(t.due_day || t.subs > 0) && (
        <Row gap={8} style={{ paddingLeft: 30 }}>
          {t.due_day ? (
            <View style={{ paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8, backgroundColor: overdue ? `${c.danger}22` : c.surface2 }}>
              <T v="small" color={overdue ? c.danger : c.muted}>{dueLabel(t.due_day, t.due_time, today)}</T>
            </View>
          ) : null}
          {t.subs > 0 && <T v="small">{`☑ ${t.subs_done}/${t.subs}`}</T>}
          {t.recur ? <T v="small">↻</T> : null}
        </Row>
      )}
    </Press>
  );
});
