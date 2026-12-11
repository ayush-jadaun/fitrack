import { useEffect, useState, type ReactNode } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { dayKey } from '@/database/db';
import {
  addSubtask, completeTask, deleteSubtask, deleteTask, getTask, listProjects, parseRecur, subtasks, toggleSubtask, uncompleteTask, updateTask,
} from '@/database/repositories/tasks';
import { addDays, firstOccurrence, fromDay, recurLabel, type Priority, type Recur } from '@/features/tasks/logic';
import { requestNotificationPermission } from '@/services/notifications';
import { useQuery } from '@/hooks/useQuery';
import { useColors } from '@/components/theme';
import { Card, Loading, Row, Screen, T } from '@/components/ui';
import { Alert } from '@/components/Dialog';
import { Button } from '@/components/nm/button';
import { Tag } from '@/components/nm/tag';
import { Textarea } from '@/components/nm/textarea';
import { haptic } from '@/components/motion';
import { priorityColor } from '@/components/tasks/TaskRow';

const DOW = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const REMIND: { label: string; dateOnly: string; min: number | null }[] = [
  { label: 'None', dateOnly: 'None', min: null }, { label: 'At time', dateOnly: '9:00 that day', min: 0 },
  { label: '10 min before', dateOnly: '8:50', min: 10 }, { label: '1 h before', dateOnly: '8:00', min: 60 },
  { label: '1 day before', dateOnly: 'Day before 9:00', min: 1440 },
];
const TIMES = ['09:00', '13:00', '18:00', '21:00'];
const validTime = (t: string) => /^([01]?\d|2[0-3]):[0-5]\d$/.test(t);

/** Edit a task: title, notes, priority, list, due date/time, reminder, repeat, checklist. */
export default function TaskDetail() {
  const c = useColors();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, reload } = useQuery(async () => ({ task: await getTask(id), subs: await subtasks(id), projects: await listProjects() }), [id]);
  const [f, setF] = useState<{ title: string; notes: string; priority: Priority; project_id: string | null; due_day: string | null; due_time: string; remind_min: number | null; recur: Recur | null } | null>(null);
  const [newSub, setNewSub] = useState('');
  const task = data?.task;

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fill the form once the task has loaded
    if (task && !f) setF({
      title: task.title, notes: task.notes ?? '', priority: task.priority, project_id: task.project_id, due_day: task.due_day,
      due_time: task.due_time ?? '', remind_min: task.remind_min, recur: parseRecur(task.recur),
    });
  }, [task]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!data) return <Loading />;
  if (!task) return <Screen><T v="muted">Task not found.</T></Screen>;
  if (!f) return <Loading />;
  const set = (p: Partial<typeof f>) => setF({ ...f, ...p });
  const today = dayKey();

  const setRecur = (r: Recur | null) => set({ recur: r, due_day: r && !f.due_day ? firstOccurrence(r, today) : f.due_day });
  const anchor = fromDay(f.due_day ?? today);
  const every = f.recur && 'every' in f.recur ? f.recur.every ?? 1 : 1;
  const setEvery = (n: number) => {
    const r = f.recur;
    if (r && (r.freq === 'daily' || r.freq === 'weekly' || r.freq === 'monthly')) setRecur({ ...r, every: Math.max(1, n) });
  };

  const save = async () => {
    if (!f.title.trim()) return Alert.alert('Add a title');
    if (f.due_time && !validTime(f.due_time)) return Alert.alert('Use 24h time, e.g. 18:30');
    if (f.remind_min != null && f.due_day && !(await requestNotificationPermission())) {
      Alert.alert('Notifications are off', 'Allow notifications for Kaizen in Settings to get reminders.');
    }
    await updateTask(task.id, {
      ...f, notes: f.notes.trim() || null, due_time: f.due_time ? f.due_time.padStart(5, '0') : null,
      remind_min: f.due_day ? f.remind_min : null,
    });
    haptic.tap();
    router.back();
  };

  const recurOptions: [string, Recur | null][] = [
    ['None', null], ['Daily', { freq: 'daily' }], ['Weekdays', { freq: 'weekdays' }],
    ['Weekly', { freq: 'weekly', days: [anchor.getDay()] }], ['Monthly', { freq: 'monthly', day: anchor.getDate() }], ['Yearly', { freq: 'yearly' }],
  ];

  return (
    <Screen>
      <Stack.Screen options={{ title: task.done_at ? 'Completed task' : 'Task' }} />
      <TextInput value={f.title} onChangeText={(v) => set({ title: v })} multiline placeholder="Task" placeholderTextColor={c.muted}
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
            <Pressable hitSlop={10} onPress={() => set({ due_day: addDays(f.due_day!, -1) })}><Ionicons name="chevron-back" size={22} color={c.accent} /></Pressable>
            <T v="h3">{fromDay(f.due_day).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}</T>
            <Pressable hitSlop={10} onPress={() => set({ due_day: addDays(f.due_day!, 1) })}><Ionicons name="chevron-forward" size={22} color={c.accent} /></Pressable>
          </Row>
        )}
        {f.due_day && (
          <Section label="TIME" inline>
            <Tag label="None" selected={!f.due_time} onPress={() => set({ due_time: '' })} />
            {TIMES.map((t) => <Tag key={t} label={t} selected={f.due_time === t} onPress={() => set({ due_time: t })} />)}
            <TextInput value={TIMES.includes(f.due_time) ? '' : f.due_time} onChangeText={(v) => set({ due_time: v })} placeholder="hh:mm" placeholderTextColor={c.muted}
              keyboardType="numbers-and-punctuation" maxLength={5}
              style={{ color: c.text, minWidth: 64, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, backgroundColor: c.surface2, textAlign: 'center' }} />
          </Section>
        )}
        {f.due_day && (
          <Section label="REMIND" inline>
            {REMIND.map((r) => <Tag key={r.label} label={f.due_time ? r.label : r.dateOnly} selected={f.remind_min === r.min} onPress={() => set({ remind_min: r.min })} />)}
          </Section>
        )}
        <Section label="REPEAT" inline>
          {recurOptions.map(([label, r]) => (
            <Tag key={label} label={label} selected={(f.recur?.freq ?? null) === (r?.freq ?? null)} onPress={() => setRecur(r)} />
          ))}
        </Section>
        {f.recur?.freq === 'weekly' && (
          <Row gap={6}>
            {DOW.map((d, i) => {
              const on = (f.recur as Extract<Recur, { freq: 'weekly' }>).days.includes(i);
              const days = (f.recur as Extract<Recur, { freq: 'weekly' }>).days;
              return (
                <Pressable key={i} onPress={() => setRecur({ ...(f.recur as Extract<Recur, { freq: 'weekly' }>), days: on ? (days.length > 1 ? days.filter((x) => x !== i) : days) : [...days, i].sort() })}
                  style={{ width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? c.accent : c.surface2 }}>
                  <T v="small" color={on ? c.accentText : c.text}>{d}</T>
                </Pressable>
              );
            })}
          </Row>
        )}
        {f.recur && ['daily', 'weekly', 'monthly'].includes(f.recur.freq) && (
          <Row gap={12}>
            <T v="small">Every</T>
            <Pressable hitSlop={8} onPress={() => setEvery(every - 1)}><Ionicons name="remove-circle-outline" size={22} color={c.accent} /></Pressable>
            <T v="h3">{`${every}`}</T>
            <Pressable hitSlop={8} onPress={() => setEvery(every + 1)}><Ionicons name="add-circle-outline" size={22} color={c.accent} /></Pressable>
          </Row>
        )}
        {f.recur && <T v="small" color={c.accent}>{recurLabel(f.recur)}</T>}
      </Card>

      <Card style={{ gap: 6 }}>
        <T v="small">{`CHECKLIST${data.subs.length ? ` · ${data.subs.filter((s) => s.done).length}/${data.subs.length}` : ''}`}</T>
        {data.subs.map((s) => (
          <Pressable key={s.id} onPress={async () => { haptic.tap(); await toggleSubtask(s); reload(); }}
            onLongPress={() => Alert.alert('Delete item?', s.title, [{ text: 'Cancel' }, { text: 'Delete', style: 'destructive', onPress: () => deleteSubtask(s.id).then(reload) }])}>
            <Row gap={10} style={{ paddingVertical: 4 }}>
              <Ionicons name={s.done ? 'checkbox' : 'square-outline'} size={20} color={s.done ? c.good : c.muted} />
              <T color={s.done ? c.muted : c.text} style={s.done ? { textDecorationLine: 'line-through', flex: 1 } : { flex: 1 }}>{s.title}</T>
            </Row>
          </Pressable>
        ))}
        <Row gap={8}>
          <TextInput value={newSub} onChangeText={setNewSub} placeholder="Add an item" placeholderTextColor={c.muted} returnKeyType="done" blurOnSubmit={false}
            onSubmitEditing={async () => { if (newSub.trim()) { await addSubtask(task.id, newSub); setNewSub(''); reload(); } }}
            style={{ flex: 1, color: c.text, paddingVertical: 8, borderBottomWidth: 1, borderColor: c.line }} />
        </Row>
      </Card>

      <Textarea label="Notes" value={f.notes} onChangeText={(v) => set({ notes: v })} minRows={3} maxRows={10} placeholder="Links, details…" />

      <Button size="lg" fullWidth onPress={save}>Save</Button>
      <Row gap={10}>
        <View style={{ flex: 1 }}>
          <Button variant="outline" fullWidth onPress={async () => {
            if (task.done_at) await uncompleteTask(task.id); else { haptic.success(); await completeTask(task.id); }
            router.back();
          }}>{task.done_at ? 'Mark not done' : f.recur ? 'Done (next one)' : 'Complete'}</Button>
        </View>
        <View style={{ flex: 1 }}>
          <Button variant="ghost" fullWidth onPress={() => Alert.alert('Delete task?', task.title, [
            { text: 'Cancel' }, { text: 'Delete', style: 'destructive', onPress: () => deleteTask(task.id).then(() => router.back()) },
          ])}>Delete</Button>
        </View>
      </Row>
    </Screen>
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
