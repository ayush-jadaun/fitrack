import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Dimensions, Pressable, TextInput, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { dayKey } from '@/database/db';
import {
  addSubtask, addTask, deleteSubtask, getTask, listProjects, parseRecur, renameSubtask, subtasks, toggleSubtask, uncompleteTask, updateTask,
} from '@/database/repositories/tasks';
import { addDays, firstOccurrence, fromDay, parseQuickAdd, parseReminds, recurLabel, validTitle, type Priority, type Recur } from '@/features/tasks/logic';
import { createNote, deleteNote, notesForTask, updateNote } from '@/database/repositories/notes';
import { ActionSheet } from '@/components/nm/action-sheet';
import { MOODS, moodEmoji } from '@/features/tasks/notes';
import { requestNotificationPermission } from '@/services/notifications';
import { reloadAllQueries, useQuery } from '@/hooks/useQuery';
import { useColors } from '@/components/theme';
import { Btn, Card, Loading, Row, Screen, T } from '@/components/ui';
import { Alert } from '@/components/Dialog';
import { Button } from '@/components/nm/button';
import { Tag } from '@/components/nm/tag';
import { Textarea } from '@/components/nm/textarea';
import { Sheet } from '@/components/nm/sheet';
import { haptic } from '@/components/motion';
import { finishTask, priorityColor, removeTask } from '@/components/tasks/TaskRow';
import { toast } from '@/components/undo';

const DOW = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const REMIND: { label: string; dateOnly: string; min: number | null }[] = [
  { label: 'None', dateOnly: 'None', min: null }, { label: 'At time', dateOnly: '9:00 that day', min: 0 },
  { label: '10 min before', dateOnly: '8:50', min: 10 }, { label: '1 h before', dateOnly: '8:00', min: 60 },
  { label: '1 day before', dateOnly: 'Day before 9:00', min: 1440 },
];
const TIMES = ['09:00', '13:00', '18:00', '21:00'];
const validTime = (t: string) => /^([01]?\d|2[0-3]):[0-5]\d$/.test(t);

type Form = { title: string; notes: string; priority: Priority; project_id: string | null; due_day: string | null; due_time: string; reminds: number[]; recur: Recur | null };
const toInput = (f: Form) => ({ ...f, notes: f.notes.trim() || null, due_time: f.due_time ? f.due_time.padStart(5, '0') : null, reminds: f.due_day ? f.reminds : [] });

/** Create (id = 'new', defaults pre-picked: type a title, tap Create) or edit a task: priority, list, due, reminders, repeat, checklist. */
export default function TaskDetail() {
  const c = useColors();
  const { id, day, project, title } = useLocalSearchParams<{ id: string; day?: string; project?: string; title?: string }>();
  const isNew = id === 'new';
  const { data, reload } = useQuery(async () => ({ task: await getTask(id), subs: await subtasks(id), projects: await listProjects(), summaries: await notesForTask(id) }), [id]);
  const [f, setF] = useState<Form | null>(null);
  const [newSub, setNewSub] = useState('');
  const [draft, setDraft] = useState<string[]>([]); // subtasks typed before the task exists, saved on Create
  const [closing, setClosing] = useState(false); // the "How did it go?" sheet
  const [mood, setMood] = useState<number | null>(null);
  const [summary, setSummary] = useState('');
  const [more, setMore] = useState(!isNew);
  const task = data?.task;

  useEffect(() => {
    if (f) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fill the form once the task has loaded
    if (task) setF({
      title: task.title, notes: task.notes ?? '', priority: task.priority, project_id: task.project_id, due_day: task.due_day,
      due_time: task.due_time ?? '', reminds: parseReminds(task.remind_mins, task.remind_min), recur: parseRecur(task.recur),
    });
    // new task defaults: P4, today (or the list's day), reminder at the time (9:00 when there's no time)
    else if (isNew) {
      // text typed into quick add (⤢): keep what it understood ("assignment 6pm p1")
      const q = title ? parseQuickAdd(title, new Date()) : null;
      setF({
        title: q?.title ?? title ?? '', notes: '', priority: q?.priority ?? 4, project_id: project || null, due_day: q?.due_day ?? (day || dayKey()),
        due_time: q?.due_time ?? '', reminds: [0], recur: q?.recur ?? null,
      });
    }
  }, [task, isNew]); // eslint-disable-line react-hooks/exhaustive-deps

  // Existing tasks save themselves: every change is written ~0.4 s later (and on leaving the screen). No Save button.
  const saved = useRef<string | null>(null);
  const pending = useRef<null | (() => void)>(null);
  useEffect(() => {
    if (!task || !f) return;
    const key = JSON.stringify(f);
    if (saved.current === null) { saved.current = key; return; } // the initial fill from the database
    if (key === saved.current || !validTitle(f.title) || (f.due_time && !validTime(f.due_time))) { pending.current = null; return; }
    const run = () => { pending.current = null; saved.current = key; updateTask(task.id, toInput(f)).catch(() => {}); };
    pending.current = run;
    const h = setTimeout(run, 400);
    return () => clearTimeout(h);
  }, [f, task]);
  useEffect(() => () => pending.current?.(), []);

  if (!data) return <Loading />;
  if (!task && !isNew) return <Screen><T v="muted">Task not found.</T></Screen>;
  if (!f) return <Loading />;
  if (task?.done_at) return <CompletedTask task={task} subs={data.subs} summaries={data.summaries} reload={reload} />;
  const set = (p: Partial<typeof f>) => setF({ ...f, ...p });
  const today = dayKey();
  const addSub = async () => {
    const t = newSub.trim();
    if (!validTitle(t)) return;
    haptic.tap();
    setNewSub('');
    if (task) { await addSubtask(task.id, t); reload(); } else setDraft([...draft, t]);
  };

  const setRecur = (r: Recur | null) => set({ recur: r, due_day: r && !f.due_day ? firstOccurrence(r, today) : f.due_day });
  const anchor = fromDay(f.due_day ?? today);
  const every = f.recur && 'every' in f.recur ? f.recur.every ?? 1 : 1;
  const setEvery = (n: number) => {
    const r = f.recur;
    if (r && (r.freq === 'daily' || r.freq === 'weekly' || r.freq === 'monthly')) setRecur({ ...r, every: Math.max(1, n) });
  };

  const save = async () => {
    if (!validTitle(f.title)) { haptic.error(); return Alert.alert('Add a title', 'The task needs a name with at least one letter or number.'); }
    if (f.due_time && !validTime(f.due_time)) { haptic.error(); return Alert.alert('Use 24h time, e.g. 18:30'); }
    if (f.reminds.length && f.due_day && !(await requestNotificationPermission())) {
      Alert.alert('Notifications are off', 'Allow notifications for Kaizen in Settings to get reminders.');
    }
    const input = toInput(f);
    if (task) await updateTask(task.id, input);
    else { const nid = await addTask(input); for (const t of draft) await addSubtask(nid, t); }
    haptic.success();
    router.back();
  };

  // Complete from the sheet: same finishTask path (recurrence + Undo); a mood or text also leaves a summary note
  const close = async (keep: boolean) => {
    if (!task) return;
    setClosing(false);
    const text = keep ? summary.trim() : '';
    const m = keep ? mood : null;
    const noteId = text || m ? await createNote({ kind: 'summary', task_id: task.id, project_id: f.project_id, mood: m, title: f.title.trim() || task.title, body: text }) : null;
    await finishTask(task, reloadAllQueries, noteId ? () => deleteNote(noteId) : undefined);
    router.back();
  };

  const recurOptions: [string, Recur | null][] = [
    ['None', null], ['Daily', { freq: 'daily' }], ['Weekdays', { freq: 'weekdays' }],
    ['Weekly', { freq: 'weekly', days: [anchor.getDay()] }], ['Monthly', { freq: 'monthly', day: anchor.getDate() }], ['Yearly', { freq: 'yearly' }],
  ];

  return (
    <Screen footer={task ? <T v="small" style={{ textAlign: 'center' }}>Changes save automatically</T> : <Btn title="Create" icon="checkmark" onPress={save} style={{ flex: 1 }} />}>
      <Stack.Screen options={{ title: !task ? 'New task' : task.done_at ? 'Editing completed task' : 'Task', headerRight: () => null }} />
      <TextInput autoFocus={isNew} value={f.title} onChangeText={(v) => set({ title: v })} multiline placeholder="Task" placeholderTextColor={c.muted}
        style={{ color: c.text, fontSize: 22, fontWeight: '700' }} />

      <Section label="PRIORITY">
        {([1, 2, 3, 4] as Priority[]).map((p) => (
          <Tag key={p} label={`P${p}`} selected={f.priority === p} onPress={() => set({ priority: p })}
            icon={<Ionicons name="flag" size={13} color={priorityColor(p, c)} />} />
        ))}
      </Section>

      <Section label="LIST">
        <Tag label="Inbox" selected={!f.project_id} onPress={() => set({ project_id: null })} />
        {data.projects.map((p) => <Tag key={p.id} label={p.name} selected={f.project_id === p.id} onPress={() => set({ project_id: p.id })} />)}
      </Section>

      <Card style={{ gap: 12 }}>
        <Section label="DUE" inline>
          <Tag label="Today" selected={f.due_day === today} onPress={() => set({ due_day: today })} />
          <Tag label="Tomorrow" selected={f.due_day === addDays(today, 1)} onPress={() => set({ due_day: addDays(today, 1) })} />
          <Tag label="Next week" selected={f.due_day === addDays(today, 7)} onPress={() => set({ due_day: addDays(today, 7) })} />
          <Tag label="None" selected={!f.due_day} onPress={() => set({ due_day: null, recur: null })} />
        </Section>
        {f.due_day && (
          <Row style={{ justifyContent: 'space-between' }}>
            <Pressable hitSlop={12} accessibilityLabel="Day before" onPress={() => { haptic.select(); set({ due_day: addDays(f.due_day!, -1) }); }}><Ionicons name="chevron-back" size={22} color={c.accent} /></Pressable>
            <T v="h3">{fromDay(f.due_day).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}</T>
            <Pressable hitSlop={12} accessibilityLabel="Day after" onPress={() => { haptic.select(); set({ due_day: addDays(f.due_day!, 1) }); }}><Ionicons name="chevron-forward" size={22} color={c.accent} /></Pressable>
          </Row>
        )}
        {!more && !f.due_time && !f.recur && (
          <Pressable onPress={() => { haptic.select(); setMore(true); }} hitSlop={8}>
            <T v="small" color={c.accent}>Time, reminders, repeat, notes ›</T>
          </Pressable>
        )}
        {(more || f.due_time || f.recur) && f.due_day && (
          <Section label="TIME" inline>
            <Tag label="None" selected={!f.due_time} onPress={() => set({ due_time: '' })} />
            {TIMES.map((t) => <Tag key={t} label={t} selected={f.due_time === t} onPress={() => set({ due_time: t })} />)}
            <TextInput value={TIMES.includes(f.due_time) ? '' : f.due_time} onChangeText={(v) => set({ due_time: v })} placeholder="hh:mm" placeholderTextColor={c.muted}
              keyboardType="numbers-and-punctuation" maxLength={5}
              style={{ color: c.text, minWidth: 64, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, backgroundColor: c.surface2, textAlign: 'center' }} />
          </Section>
        )}
        {(more || f.due_time || f.recur) && f.due_day && (
          <Section label="REMIND" inline>
            {REMIND.map((r) => {
              // pick as many as you like; None clears them
              const on = r.min == null ? !f.reminds.length : f.reminds.includes(r.min);
              const toggle = () => set({ reminds: r.min == null ? [] : on ? f.reminds.filter((m) => m !== r.min) : [...f.reminds, r.min] });
              return <Tag key={r.label} label={f.due_time ? r.label : r.dateOnly} selected={on} onPress={toggle} />;
            })}
          </Section>
        )}
        {(more || f.due_time || f.recur) && <Section label="REPEAT" inline>
          {recurOptions.map(([label, r]) => (
            <Tag key={label} label={label} selected={(f.recur?.freq ?? null) === (r?.freq ?? null)} onPress={() => setRecur(r)} />
          ))}
        </Section>}
        {f.recur?.freq === 'weekly' && (
          <Row gap={6}>
            {DOW.map((d, i) => {
              const on = (f.recur as Extract<Recur, { freq: 'weekly' }>).days.includes(i);
              const days = (f.recur as Extract<Recur, { freq: 'weekly' }>).days;
              return (
                <Pressable key={i} accessibilityLabel={`Repeat on ${['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][i]}`} accessibilityState={{ selected: on }}
                  onPress={() => setRecur({ ...(f.recur as Extract<Recur, { freq: 'weekly' }>), days: on ? (days.length > 1 ? days.filter((x) => x !== i) : days) : [...days, i].sort() })}
                  hitSlop={4} style={{ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? c.accent : c.surface2 }}>
                  <T v="small" color={on ? c.accentText : c.text}>{d}</T>
                </Pressable>
              );
            })}
          </Row>
        )}
        {f.recur && ['daily', 'weekly', 'monthly'].includes(f.recur.freq) && (
          <Row gap={12}>
            <T v="small">Every</T>
            <Pressable hitSlop={12} accessibilityLabel="Less often" onPress={() => setEvery(every - 1)}><Ionicons name="remove-circle-outline" size={22} color={c.accent} /></Pressable>
            <T v="h3">{`${every}`}</T>
            <Pressable hitSlop={12} accessibilityLabel="More often" onPress={() => setEvery(every + 1)}><Ionicons name="add-circle-outline" size={22} color={c.accent} /></Pressable>
          </Row>
        )}
        {f.recur && <T v="small" color={c.accent}>{recurLabel(f.recur)}</T>}
      </Card>

      <Card style={{ gap: 6 }}>
        <T v="small">{`SUBTASKS${data.subs.length ? ` · ${data.subs.filter((s) => s.done).length}/${data.subs.length}` : ''}`}</T>
        {!task && draft.map((t, i) => (
          <SubLine key={`${i}-${t}`} title={t} done={false}
            onRename={(v) => setDraft((d) => d.map((x, j) => (j === i ? v : x)))}
            onDelete={() => {
              haptic.heavy();
              setDraft((d) => d.filter((_, j) => j !== i));
              toast(`Removed "${t}"`, () => setDraft((d) => [...d.slice(0, i), t, ...d.slice(i)]));
            }} />
        ))}
        {data.subs.map((s) => (
          <SubLine key={s.id} title={s.title} done={!!s.done}
            onToggle={async () => { await toggleSubtask(s); reload(); }}
            onRename={async (v) => { await renameSubtask(s.id, v); reload(); }}
            onDelete={async () => { haptic.heavy(); const undo = await deleteSubtask(s.id); reload(); toast(`Removed "${s.title}"`, async () => { await undo(); reload(); }); }} />
        ))}
        <Row gap={8}>
          <TextInput value={newSub} onChangeText={setNewSub} placeholder="Add a subtask" placeholderTextColor={c.muted} returnKeyType="done" blurOnSubmit={false}
            onSubmitEditing={addSub}
            style={{ flex: 1, color: c.text, paddingVertical: 8, borderBottomWidth: 1, borderColor: c.line }} />
          <Pressable onPress={addSub} hitSlop={12} accessibilityLabel="Add subtask"><Ionicons name="add-circle" size={26} color={newSub.trim() ? c.accent : c.muted} /></Pressable>
        </Row>
      </Card>

      {(more || !!f.notes) && <Textarea label="Notes" value={f.notes} onChangeText={(v) => set({ notes: v })} minRows={3} maxRows={10} placeholder="Links, details…" />}

      {data.summaries.length > 0 && (
        <Card style={{ gap: 10 }}>
          <T v="small">{`SUMMARIES · ${data.summaries.length}`}</T>
          {data.summaries.map((s) => (
            <Pressable key={s.id} onPress={() => router.push({ pathname: '/tasks/note/[id]', params: { id: s.id } })}
              accessibilityLabel={`Summary from ${new Date(s.created_at).toLocaleDateString()}`}>
              <Row gap={10} style={{ alignItems: 'flex-start' }}>
                <T style={{ fontSize: 20 }}>{moodEmoji(s.mood) || '📝'}</T>
                <View style={{ flex: 1, gap: 2 }}>
                  <T v="small">{new Date(s.created_at).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })}</T>
                  {s.body ? <T numberOfLines={4}>{s.body}</T> : null}
                </View>
              </Row>
            </Pressable>
          ))}
        </Card>
      )}

      {task && <Row gap={10}>
        <View style={{ flex: 1 }}>
          <Button variant="outline" fullWidth onPress={async () => {
            if (task.done_at) { haptic.tap(); await uncompleteTask(task.id); router.back(); } else { haptic.select(); setClosing(true); }
          }}>{task.done_at ? 'Mark not done' : f.recur ? 'Done (next one)' : 'Complete'}</Button>
        </View>
        <View style={{ flex: 1 }}>
          <Button variant="ghost" fullWidth color={c.danger} onPress={() => { removeTask(task, reloadAllQueries); router.back(); }}>Delete</Button>
        </View>
      </Row>}

      {/* Complete → "How did it go?": optional mood + text, saved as a summary note. Ticking the ring elsewhere stays instant. */}
      <Sheet visible={closing} onClose={() => setClosing(false)} title="How did it go?" height={Math.round(Dimensions.get('window').height * 0.5)} scrollable>
        <View style={{ gap: 14, paddingBottom: 16 }}>
          <Row gap={6} style={{ flexWrap: 'wrap' }}>
            {MOODS.map((m) => (
              <Tag key={m.mood} label={`${m.emoji} ${m.label}`} selected={mood === m.mood} onPress={() => { haptic.select(); setMood(mood === m.mood ? null : m.mood); }} />
            ))}
          </Row>
          <Textarea label="Summary / feedback" value={summary} onChangeText={setSummary} minRows={3} maxRows={6} placeholder="What worked, what to change next time…" />
          <Btn title="Complete" icon="checkmark" onPress={() => close(true)} />
          <Btn kind="ghost" title="Skip summary" onPress={() => close(false)} />
        </View>
      </Sheet>
    </Screen>
  );
}

/** One checklist line: the box toggles, tapping the text edits it inline (Return/blur saves, ✕ deletes), hold deletes. */
function SubLine({ title, done, onToggle, onRename, onDelete }: {
  title: string; done: boolean; onToggle?: () => void; onRename: (t: string) => void; onDelete: () => void;
}) {
  const c = useColors();
  const [edit, setEdit] = useState<string | null>(null);
  const gone = useRef(false);
  const commit = () => {
    if (edit == null || gone.current) return;
    setEdit(null); // empty/invalid text just restores the old title
    if (validTitle(edit) && edit.trim() !== title) onRename(edit.trim());
  };
  const del = () => { gone.current = true; setEdit(null); onDelete(); };
  return (
    <Row gap={10} style={{ paddingVertical: 4 }}>
      <Pressable onPress={onToggle ? () => { haptic.tap(); onToggle(); } : undefined} disabled={!onToggle} hitSlop={10}
        accessibilityRole="checkbox" accessibilityState={{ checked: done }} accessibilityLabel={title}>
        <Ionicons name={done ? 'checkbox' : 'square-outline'} size={20} color={done ? c.good : c.muted} />
      </Pressable>
      {edit != null ? (
        <TextInput autoFocus value={edit} onChangeText={setEdit} onSubmitEditing={commit} onBlur={commit} returnKeyType="done" submitBehavior="blurAndSubmit"
          style={{ flex: 1, color: c.text, fontSize: 15, padding: 0 }} />
      ) : (
        <Pressable style={{ flex: 1 }} onPress={() => setEdit(title)} onLongPress={del} accessibilityHint="Tap to edit, hold to delete">
          <T color={done ? c.muted : c.text} style={done ? { textDecorationLine: 'line-through' } : undefined}>{title}</T>
        </Pressable>
      )}
      {edit != null && (
        <Pressable onPress={del} hitSlop={10} accessibilityLabel={`Delete ${title}`}>
          <Ionicons name="close" size={18} color={c.muted} />
        </Pressable>
      )}
    </Row>
  );
}

function Section({ label, children }: { label: string; children: ReactNode; inline?: boolean }) {
  return (
    <View style={{ gap: 8 }}>
      <T v="small">{label}</T>
      <Row gap={6} style={{ flexWrap: 'wrap' }}>{children}</Row>
    </View>
  );
}

/** How late/early it got done, from the due day (no due day: nothing to say). */
function timing(due: string | null, doneAt: number) {
  if (!due) return null;
  const d = Math.round((fromDay(dayKey(doneAt)).getTime() - fromDay(due).getTime()) / 86400000);
  return d === 0 ? 'On time' : d < 0 ? `${-d} day${d === -1 ? '' : 's'} early` : `${d} day${d === 1 ? '' : 's'} late`;
}

/**
 * A finished task is a record, not a form. Hierarchy: what it was and when (hero) → how it went (the one thing worth
 * adding here: tap a mood, optionally write) → what was in it → a single quiet "Reopen" (which brings the full editor
 * back). Rare actions (do it again, delete) live in the ⋯ menu, not as equal-weight buttons.
 */
function CompletedTask({ task, subs, summaries, reload }: {
  task: NonNullable<Awaited<ReturnType<typeof getTask>>>;
  subs: Awaited<ReturnType<typeof subtasks>>;
  summaries: Awaited<ReturnType<typeof notesForTask>>;
  reload: () => void;
}) {
  const c = useColors();
  const [menu, setMenu] = useState(false);
  const [draft, setDraft] = useState<{ id: string; mood: number | null; text: string } | null>(null); // summary being written now
  const doneAt = task.done_at!;
  const when = new Date(doneAt).toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const late = timing(task.due_day, doneAt);
  const subsDone = subs.filter((x) => x.done).length;

  // one tap on a mood saves the summary; the text box then appears for an optional note (saved on blur)
  const pickMood = async (m: number) => {
    haptic.select();
    if (draft) { await updateNote(draft.id, { mood: m }); setDraft({ ...draft, mood: m }); return; }
    const id = await createNote({ kind: 'summary', task_id: task.id, project_id: task.project_id, mood: m, title: task.title, body: '' });
    setDraft({ id, mood: m, text: '' });
  };
  const saveText = async () => { if (draft) { await updateNote(draft.id, { body: draft.text.trim() }); haptic.success(); } };
  const again = async () => {
    const id = await addTask({ title: task.title, notes: task.notes, priority: task.priority, project_id: task.project_id, due_day: dayKey(), reminds: [] });
    for (const x of subs) await addSubtask(id, x.title);
    haptic.success();
    reloadAllQueries();
    router.replace({ pathname: '/tasks/[id]', params: { id } });
  };
  const shown = summaries.filter((x) => x.id !== draft?.id);

  return (
    <Screen>
      <Stack.Screen options={{
        title: '',
        headerRight: () => (
          <Pressable onPress={() => { haptic.tap(); setMenu(true); }} hitSlop={10} accessibilityRole="button" accessibilityLabel="More actions">
            <Ionicons name="ellipsis-horizontal-circle-outline" size={24} color={c.text} />
          </Pressable>
        ),
      }} />

      {/* 1. hero */}
      <View style={{ gap: 6 }}>
        <Row gap={6}>
          <Ionicons name="checkmark-circle" size={18} color={c.good} />
          <T v="small" color={c.good}>{`DONE · ${when.toUpperCase()}`}</T>
        </Row>
        <T v="h1">{task.title}</T>
        <Row gap={10} style={{ flexWrap: 'wrap' }}>
          {late && <T v="small" color={late.includes('late') ? c.warn : c.muted}>{late}</T>}
          {task.project_name && (
            <Row gap={4}>
              <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: task.project_color ?? c.muted }} />
              <T v="small">{task.project_name}</T>
            </Row>
          )}
          {task.priority < 4 && <T v="small" color={priorityColor(task.priority, c)}>{`P${task.priority}`}</T>}
        </Row>
      </View>

      {/* 2. how it went */}
      {shown.map((x) => (
        <Pressable key={x.id} onPress={() => router.push({ pathname: '/tasks/note/[id]', params: { id: x.id } })}>
          <Row gap={12} style={{ alignItems: 'flex-start' }}>
            <T style={{ fontSize: 26 }}>{moodEmoji(x.mood) || '📝'}</T>
            <View style={{ flex: 1, gap: 2 }}>
              <T color={x.body ? c.text : c.muted}>{x.body || (MOODS.find((m) => m.mood === x.mood)?.label ?? 'Summary')}</T>
              <T v="small">{new Date(x.created_at).toLocaleDateString([], { day: 'numeric', month: 'short' })}</T>
            </View>
          </Row>
        </Pressable>
      ))}
      {(draft || !shown.length) && (
        <Card style={{ gap: 12 }}>
          <T v="small">HOW DID IT GO?</T>
          <Row gap={8}>
            {MOODS.map((m) => {
              const on = draft?.mood === m.mood;
              return (
                <Pressable key={m.mood} onPress={() => pickMood(m.mood)} accessibilityRole="button" accessibilityLabel={m.label} accessibilityState={{ selected: on }}
                  style={{ flex: 1, alignItems: 'center', gap: 4, paddingVertical: 10, borderRadius: 14, borderWidth: 1,
                    borderColor: on ? c.accent : c.border, backgroundColor: on ? c.accent + '1A' : 'transparent' }}>
                  <T style={{ fontSize: 26 }}>{m.emoji}</T>
                  <T v="small" color={on ? c.text : c.muted}>{m.label}</T>
                </Pressable>
              );
            })}
          </Row>
          {draft && (
            <Textarea value={draft.text} onChangeText={(t) => setDraft({ ...draft, text: t })} onBlur={saveText}
              minRows={2} maxRows={8} placeholder="Anything to remember for next time? (optional)" />
          )}
        </Card>
      )}

      {/* 3. what was in it */}
      {subs.length > 0 && (
        <View style={{ gap: 6 }}>
          <T v="small">{`SUBTASKS · ${subsDone}/${subs.length}`}</T>
          {subs.map((x) => (
            <Row key={x.id} gap={10}>
              <Ionicons name={x.done ? 'checkmark-circle' : 'ellipse-outline'} size={18} color={x.done ? c.good : c.muted} />
              <T color={x.done ? c.text : c.muted} style={{ flex: 1 }}>{x.title}</T>
            </Row>
          ))}
        </View>
      )}
      {!!task.notes && (
        <View style={{ gap: 6 }}>
          <T v="small">NOTES</T>
          <T>{task.notes}</T>
        </View>
      )}

      {/* 4. one quiet way back to editing */}
      <Btn kind="ghost" icon="arrow-undo-outline" title="Reopen task" onPress={async () => { await saveText(); haptic.tap(); await uncompleteTask(task.id); reloadAllQueries(); reload(); }} />

      <ActionSheet isOpen={menu} onClose={() => setMenu(false)} title={task.title}
        actions={[
          { label: 'Do it again (new task for today)', onPress: again },
          { label: 'Delete', variant: 'destructive', onPress: () => { removeTask(task, reloadAllQueries); router.back(); } },
        ]} />
    </Screen>
  );
}
