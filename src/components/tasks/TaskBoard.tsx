import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Keyboard, Pressable, ScrollView, TextInput, View, useWindowDimensions } from 'react-native';
import { router } from 'expo-router';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  measure, runOnJS, scrollTo, useAnimatedRef, useAnimatedStyle, useFrameCallback, useScrollOffset, useSharedValue, withSpring, withTiming,
  type AnimatedRef, type SharedValue,
} from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { dayKey } from '@/database/db';
import { addTask, applyDrop, deleteTask, ensureProject, getTaskPref, setTaskPref, type Project, type Task } from '@/database/repositories/tasks';
import { boardColumns, dropInto, dueLabel, parseQuickAdd, validTitle, type Column, type GroupBy } from '@/features/tasks/logic';
import { useColors } from '../theme';
import { haptic } from '../motion';
import { toast } from '../undo';
import { Press, Row, T } from '../ui';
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

const PAD = 16, GAP = 12, EDGE = 40, AUTO_MS = 450;
const SPRING = { damping: 18, stiffness: 220 };
type Drag = { t: Task; from: number };
/** Everything a card needs to start a drag. Built once per board, so a drag never re-renders the cards. */
type DragApi = {
  board: AnimatedRef<View>; dragId: SharedValue<string>; drops: SharedValue<boolean[]>;
  ox: SharedValue<number>; oy: SharedValue<number>; tx: SharedValue<number>; ty: SharedValue<number>;
  cw: SharedValue<number>; grab: SharedValue<number>; lift: SharedValue<number>; hover: SharedValue<number>; from: SharedValue<number>;
  lifted: (t: Task, col: number) => void; dropped: (col: number) => void; settle: (tap: boolean) => void; sheet: (t: Task, col: number) => void;
};

/**
 * Kanban board: columns paged horizontally at ~85% width so the next one peeks in. Tap a card to open it,
 * tap its ring to complete it, hold it (250 ms) and drag it onto another column to move it (Undo in the toast).
 * Hold and let go without moving, or use the screen-reader action, for the "Move to…" sheet. "+" adds into a column.
 *
 * Gestures: each card has an RNGH Pan with activateAfterLongPress(250). Before it activates, a moving finger
 * fails it, so the column's vertical scroll and the horizontal pager behave normally; when it activates, RNGH
 * cancels the card's Pressables and we turn `scrollEnabled` off on the pager and the columns until the drop.
 * That was preferred over simultaneousWithExternalGesture: the lists are plain RN scroll views, not RNGH ones,
 * so there is no gesture ref to coordinate with, and disabling scroll is deterministic on both platforms.
 * Drag position, hover and auto-scroll run on the UI thread; JS only hears about lift, column change and drop.
 */
export function TaskBoard({ tasks, by, projects, projectId, onChange }: {
  tasks: Task[]; by: GroupBy; projects: Project[]; projectId?: string | null; onChange: () => void;
}) {
  const colors = useColors();
  const { width } = useWindowDimensions();
  const [h, setH] = useState(0);
  const [moving, setMoving] = useState<{ t: Task; from: string } | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [hover, setHover] = useState(-1);
  const today = dayKey();
  const cols = useMemo(() => boardColumns(tasks, by, today, projects), [tasks, by, today, projects]);
  const colW = Math.round(width * 0.85);
  const step = colW + GAP;

  const move = useCallback(async (t: Task, key: string) => {
    const drop = dropInto(by, key, today);
    if (!drop) return;
    if ('complete' in drop) return finishTask(t, onChange);
    haptic.select();
    const undo = await applyDrop(t, drop);
    onChange();
    toast(`Moved to ${cols.find((c) => c.key === key)?.title ?? key}`, async () => { await undo(); onChange(); });
  }, [by, today, cols, onChange]);

  // ---- drag state on the UI thread ----
  const boardRef = useAnimatedRef<View>();
  const pagerRef = useAnimatedRef<FlatList<Column<Task>>>();
  const scrollX = useScrollOffset(pagerRef);
  const dragId = useSharedValue('');
  const drops = useSharedValue<boolean[]>([]);
  const ox = useSharedValue(0), oy = useSharedValue(0), tx = useSharedValue(0), ty = useSharedValue(0);
  const cw = useSharedValue(0), grab = useSharedValue(0), lift = useSharedValue(0), hoverSv = useSharedValue(-1), from = useSharedValue(-1);
  const bw = useSharedValue(width), lastAuto = useSharedValue(0);
  useEffect(() => { drops.set(cols.map((col) => !!dropInto(by, col.key, today))); }, [cols, by, today, drops]);
  useEffect(() => { bw.set(width); }, [width, bw]);

  // Each frame while dragging: which column is under the finger (finger x in board coords + pager offset,
  // against the same PAD/GAP/colW the pager is laid out with), and edge auto-scroll, one column per AUTO_MS.
  const auto = useFrameCallback((f) => {
    const n = drops.get().length;
    if (!n) return;
    const fx = ox.get() + grab.get() + tx.get();
    const i = Math.min(n - 1, Math.max(0, Math.floor((fx + scrollX.get() - PAD + GAP / 2) / step)));
    if (i !== hoverSv.get()) { hoverSv.set(i); runOnJS(setHoverJs)(i); }
    if (f.timestamp - lastAuto.get() < AUTO_MS) return;
    const dir = fx < EDGE ? -1 : fx > bw.get() - EDGE ? 1 : 0;
    const page = Math.round(scrollX.get() / step) + dir;
    if (dir && page >= 0 && page < n) { lastAuto.set(f.timestamp); scrollTo(pagerRef, page * step, 0, true); }
  }, false);
  function setHoverJs(i: number) { haptic.select(); setHover(i); }

  const live = useRef({ cols, move });
  useEffect(() => { live.current = { cols, move }; });
  const dragRef = useRef<Drag | null>(null);
  const api = useMemo<DragApi>(() => {
    const end = () => {
      auto.setActive(false);
      dragRef.current = null;
      setDrag(null); setHover(-1);
      hoverSv.set(-1); from.set(-1); lift.set(0); tx.set(0); ty.set(0);
    };
    return {
      board: boardRef, dragId, drops, ox, oy, tx, ty, cw, grab, lift, hover: hoverSv, from,
      lifted: (t, col) => { haptic.heavy(); dragRef.current = { t, from: col }; setDrag({ t, from: col }); setHover(col); auto.setActive(true); },
      dropped: (col) => {
        const d = dragRef.current;
        const key = live.current.cols[col]?.key;
        end();
        if (!d || !key) { dragId.set(''); return; }
        // Keep the faint placeholder until the move has been written, so the card doesn't flash back first.
        Promise.resolve(live.current.move(d.t, key)).finally(() => dragId.set(''));
      },
      settle: (tap) => {
        const d = dragRef.current;
        end(); dragId.set('');
        if (tap && d) setMoving({ t: d.t, from: live.current.cols[d.from]?.key ?? '' });
      },
      sheet: (t, col) => setMoving({ t, from: live.current.cols[col]?.key ?? '' }),
    };
  }, [auto, boardRef, dragId, drops, ox, oy, tx, ty, cw, grab, lift, hoverSv, from]);

  const overlay = useAnimatedStyle(() => ({
    width: cw.get(),
    transform: [{ translateX: ox.get() + tx.get() }, { translateY: oy.get() + ty.get() }, { scale: 1 + 0.04 * lift.get() }],
  }));

  const renderItem = useCallback(({ item, index }: { item: Column<Task>; index: number }) => (
    <BoardColumn col={item} index={index} width={colW} height={h} by={by} projectId={projectId} onChange={onChange} api={api}
      locked={!!drag} hot={!!drag && hover === index && index !== drag.from && !!dropInto(by, item.key, today)} />
  ), [colW, h, by, projectId, onChange, api, drag, hover, today]);

  const targets = moving ? cols.filter((c) => c.key !== moving.from && dropInto(by, c.key, today)) : [];
  return (
    <Animated.View ref={boardRef} style={{ flex: 1 }} onLayout={(e) => setH(e.nativeEvent.layout.height)}>
      {h > 0 && (
        <Animated.FlatList ref={pagerRef} horizontal data={cols} keyExtractor={(c) => c.key} showsHorizontalScrollIndicator={false}
          scrollEnabled={!drag} extraData={`${hover}:${drag?.from ?? -1}`}
          snapToInterval={step} decelerationRate="fast" contentContainerStyle={{ paddingHorizontal: PAD, gap: GAP }}
          renderItem={renderItem} />
      )}
      {drag && (
        <Animated.View pointerEvents="none" style={[{
          position: 'absolute', left: 0, top: 0, borderRadius: 14, backgroundColor: colors.bg,
          shadowColor: '#000', shadowOpacity: 0.3, shadowRadius: 14, shadowOffset: { width: 0, height: 8 }, elevation: 12,
        }, overlay]}>
          <View style={cardStyle(colors)}><CardBody t={drag.t} /></View>
        </Animated.View>
      )}
      <ActionSheet isOpen={!!moving} onClose={() => setMoving(null)} title={moving ? `Move "${moving.t.title}" to…` : undefined}
        actions={moving ? targets.map((c) => ({ label: c.title, onPress: () => move(moving.t, c.key) })) : []} />
    </Animated.View>
  );
}

const BoardColumn = memo(function BoardColumn({ col, index, width, height, by, projectId, onChange, api, locked, hot }: {
  col: Column<Task>; index: number; width: number; height: number; by: GroupBy; projectId?: string | null; onChange: () => void;
  api: DragApi; locked: boolean; hot: boolean;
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
    <View style={{ width, height, backgroundColor: hot ? `${c.accent}1A` : c.surface, borderRadius: 18, borderWidth: hot ? 2 : 1,
      borderColor: hot ? c.accent : c.line, padding: hot ? 11 : 12, gap: 8 }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <T v="h3" color={col.key === 'overdue' && col.tasks.length ? c.danger : c.text}>{col.title}</T>
        <T v="small">{`${col.tasks.length}`}</T>
      </Row>
      <ScrollView style={{ flex: 1 }} scrollEnabled={!locked} contentContainerStyle={{ gap: 8, paddingBottom: 8 }} showsVerticalScrollIndicator={false}>
        {col.tasks.map((t) => <BoardCard key={t.id} t={t} col={index} onChange={onChange} api={api} />)}
        {col.tasks.length === 0 && <T v="small" style={{ paddingVertical: 12, textAlign: 'center' }}>{col.key === 'done' ? 'Finished tasks land here for 7 days.' : 'Nothing here. Hold a card and drag it in.'}</T>}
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

const cardStyle = (c: ReturnType<typeof useColors>) =>
  ({ backgroundColor: c.bg, borderRadius: 14, borderWidth: 1, borderColor: c.line, padding: 12, gap: 6 }) as const;
const MOVE_ACTIONS = [{ name: 'move', label: 'Move to…' }];

const BoardCard = memo(function BoardCard({ t, col, onChange, api }: { t: Task; col: number; onChange: () => void; api: DragApi }) {
  const c = useColors();
  const card = useAnimatedRef<View>();
  const { dragId } = api;
  const id = t.id;
  const dim = useAnimatedStyle(() => ({ opacity: dragId.get() === id ? 0.3 : 1 }));

  const pan = useMemo(() => {
    const { board, drops, ox, oy, tx, ty, cw, grab, lift, hover, from } = api;
    const lifted = () => api.lifted(t, col);
    const dropped = (i: number) => api.dropped(i);
    const settle = (tap: boolean) => api.settle(tap);
    return Gesture.Pan().activateAfterLongPress(250)
      // measure() runs in this UI-thread worklet when the drag starts, not during render.
      // oxlint-disable-next-line react/refs
      .onStart((e) => {
        const b = measure(board), m = measure(card);
        if (!b || !m) return;
        ox.set(m.pageX - b.pageX); oy.set(m.pageY - b.pageY); cw.set(m.width); grab.set(e.x);
        tx.set(0); ty.set(0); from.set(col); hover.set(col); dragId.set(id);
        lift.set(withSpring(1, SPRING));
        runOnJS(lifted)();
      })
      .onUpdate((e) => { if (dragId.get() === id) { tx.set(e.translationX); ty.set(e.translationY); } })
      .onEnd((_e, ok) => {
        if (dragId.get() !== id) return;
        const i = hover.get();
        if (ok && i >= 0 && i !== from.get() && drops.get()[i]) { runOnJS(dropped)(i); return; }
        const tap = ok && Math.abs(tx.get()) < 8 && Math.abs(ty.get()) < 8;
        tx.set(withSpring(0, SPRING)); ty.set(withSpring(0, SPRING));
        lift.set(withTiming(0, { duration: 220 }, () => runOnJS(settle)(tap)));
      });
  }, [api, t, col, id, dragId, card]);

  return (
    <GestureDetector gesture={pan}>
      <Animated.View ref={card} style={dim}>
        <Press onPress={() => router.push({ pathname: '/tasks/[id]', params: { id: t.id } })} haptics={false}
          accessibilityActions={MOVE_ACTIONS} onAccessibilityAction={(e) => { if (e.nativeEvent.actionName === 'move') api.sheet(t, col); }}
          style={cardStyle(c)}>
          <CardBody t={t} onChange={onChange} />
        </Press>
      </Animated.View>
    </GestureDetector>
  );
});

/** A card's contents; also drawn, without handlers, as the lifted copy that follows the finger. */
function CardBody({ t, onChange }: { t: Task; onChange?: () => void }) {
  const c = useColors();
  const col = priorityColor(t.priority, c);
  const today = dayKey();
  const done = !!t.done_at;
  const overdue = !done && !!t.due_day && t.due_day < today;
  return (
    <>
      <Row gap={10} style={{ alignItems: 'flex-start' }}>
        <Pressable onPress={() => !done && onChange && finishTask(t, onChange)} disabled={done || !onChange} hitSlop={10} accessibilityLabel={done ? 'Completed' : 'Complete task'}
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
    </>
  );
}
