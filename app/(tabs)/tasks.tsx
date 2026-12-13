import { useEffect, useMemo, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { dayKey } from '@/database/db';
import { PROJECT_COLORS, boardTasks, doneTasks, listProjects, openTasks, saveProject } from '@/database/repositories/tasks';
import { dueLabel, groupToday, groupUpcoming } from '@/features/tasks/logic';
import { getKV, setKV } from '@/database/repositories/kv';
import { useQuery } from '@/hooks/useQuery';
import { useColors } from '@/components/theme';
import { Btn, Card, Info, Loading, Press, Row, Screen, Segmented, T } from '@/components/ui';
import { haptic } from '@/components/motion';
import { TaskRow, useTaskActions } from '@/components/tasks/TaskRow';
import { QuickAddTask } from '@/components/tasks/QuickAddTask';
import { LayoutToggle, TaskBoard, useTaskLayout } from '@/components/tasks/TaskBoard';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { Illustration } from '@/components/art/Illustration';
import { NotesList } from '@/components/tasks/NotesList';

type View_ = 'today' | 'upcoming' | 'projects' | 'done';
type Mode = 'tasks' | 'notes';
const MODE_KEY = 'tasks.mode'; // local pref: which half of the tab was open last
const DONE_PAGE = 30;
const OVERDUE_CAP = 5;

/** Tasks: answer first (what's left today), natural-language quick add, then Today / Upcoming / Lists / Done. Hold a task for actions. */
export default function TasksTab() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const headerHeight = useHeaderHeight();
  const [mode, setMode] = useState<Mode | null>(null);
  useEffect(() => { getKV(MODE_KEY).then((m) => setMode(m === 'notes' ? 'notes' : 'tasks')).catch(() => setMode('tasks')); }, []);
  const [view, setView] = useState<View_>('today');
  const [doneLimit, setDoneLimit] = useState(DONE_PAGE);
  const [allOverdue, setAllOverdue] = useState(false);
  const l = useTaskLayout('tab');
  const board = l.layout === 'board';
  const { data, reload } = useQuery(async () => {
    const [open, projects, done] = await Promise.all([
      board ? boardTasks() : openTasks(), listProjects(), view === 'done' && !board ? doneTasks(doneLimit) : Promise.resolve([]),
    ]);
    return { open: board ? open.filter((t) => !t.done_at) : open, all: open, projects, done };
  }, [view, board, doneLimit]);
  const actions = useTaskActions(reload);
  const today = dayKey();
  const groups = useMemo(() => data && ({
    ...groupToday(data.open, today),
    upcoming: groupUpcoming(data.open, today).filter((g) => g.tasks.length),
    inbox: data.open.filter((t) => !t.project_id).length,
  }), [data, today]);
  const modeSwitch = (
    <Segmented value={mode ?? 'tasks'} onChange={(m) => { setMode(m); setKV(MODE_KEY, m).catch(() => {}); }}
      options={[{ key: 'tasks', label: 'Tasks' }, { key: 'notes', label: 'Notes' }]} />
  );
  if (mode === 'notes') return <NotesList header={modeSwitch} />;
  if (!data || !groups || !mode) return <Loading />;
  const { overdue, today: due } = groups;
  const left = overdue.length + due.length;
  const row = (t: (typeof data.open)[number], showProject = true) => <TaskRow key={t.id} task={t} onChange={reload} onLongPress={actions.open} showProject={showProject} />;
  const answer = (
    <Row style={{ justifyContent: 'space-between', alignItems: 'flex-end' }}>
      <View>
        <T v="h1">{left ? `${left} to do today` : 'All clear today'}</T>
        {overdue.length > 0 && <T v="small" color={c.danger}>{`${overdue.length} overdue`}</T>}
      </View>
    </Row>
  );

  if (board) {
    return (
      // the "Add to…" box sits at the bottom of each column: lift the board above the keyboard
      // (KAV owns paddingBottom, so the layout padding lives on the inner View; the offset nets out header and tab bar)
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={headerHeight - insets.bottom - 60}
        style={{ flex: 1, backgroundColor: c.bg }}>
        <View style={{ flex: 1, paddingTop: 16, paddingBottom: insets.bottom + 60, gap: 12 }}>
          <View style={{ paddingHorizontal: 16, gap: 12 }}>
            {modeSwitch}
            {answer}
            <LayoutToggle l={l} />
          </View>
          <TaskBoard tasks={data.all} by={l.group} projects={data.projects} onChange={reload} />
        </View>
      </KeyboardAvoidingView>
    );
  }

  return (
    <Screen>
      {modeSwitch}
      <Row style={{ justifyContent: 'space-between', alignItems: 'flex-end' }}>
        <View>
          <T v="h1">{left ? `${left} to do today` : 'All clear today'}</T>
          {overdue.length > 0 && <T v="small" color={c.danger}>{`${overdue.length} overdue`}</T>}
        </View>
        <Info title="Quick add" text={'Type naturally and Kaizen picks out the details:\n\n• Dates: today, tomorrow, fri, next mon, 15 jan, in 3 days\n• Time: 9am, 6:30pm, 18:00 (adds a reminder)\n• Priority: p1 (urgent) … p4\n• List: #College\n• Repeat: daily, every weekday, every mon and thu, every month, every 2 weeks\n\nExample: "Pay rent 1 jan 10am p1 #Home every month"\n\nTap ⤢ for the full form. Hold a task to move it to tomorrow or delete it.'} />
      </Row>

      <LayoutToggle l={l} />
      <QuickAddTask onAdded={reload} defaultDay={view === 'today' ? today : undefined} />

      <Segmented value={view} onChange={(v) => { haptic.select(); setView(v); }} options={[
        { key: 'today', label: 'Today' }, { key: 'upcoming', label: 'Upcoming' }, { key: 'projects', label: 'Lists' }, { key: 'done', label: 'Done' },
      ]} />

      {view === 'today' && (
        left === 0 ? (
          <Card style={{ alignItems: 'center', gap: 8, paddingVertical: 24 }}>
            <Illustration name="tasks" size={88} />
            <T v="h3">Nothing due today</T>
            <T v="small" style={{ textAlign: 'center' }}>Enjoy it, or type tomorrow’s first task above.</T>
          </Card>
        ) : (
          <>
            {overdue.length > 0 && (
              <Card style={{ gap: 2 }}>
                <T v="small" color={c.danger}>{`OVERDUE · ${overdue.length}`}</T>
                {(allOverdue ? overdue : overdue.slice(0, OVERDUE_CAP)).map((t) => row(t))}
                {!allOverdue && overdue.length > OVERDUE_CAP && (
                  <Btn small kind="ghost" title={`Show all ${overdue.length}`} onPress={() => { haptic.select(); setAllOverdue(true); }} />
                )}
              </Card>
            )}
            {due.length > 0 && (
              <Card style={{ gap: 2 }}>
                <T v="small">{`TODAY · ${due.length}`}</T>
                {due.map((t) => row(t))}
              </Card>
            )}
          </>
        )
      )}

      {view === 'upcoming' && (groups.upcoming.length === 0
        ? <Card><T v="muted">Nothing in the next 7 days. Add “… fri” or “… next mon” above to plan ahead.</T></Card>
        : groups.upcoming.map((g) => (
          <Card key={g.day} style={{ gap: 2 }}>
            <T v="small">{`${dueLabel(g.day, null, today).toUpperCase()} · ${new Date(g.day + 'T00:00').toLocaleDateString([], { day: 'numeric', month: 'short' })}`}</T>
            {g.tasks.map((t) => row(t))}
          </Card>
        )))}

      {view === 'projects' && <Projects projects={data.projects} inbox={groups.inbox} onChange={reload} />}

      {view === 'done' && (
        <Card style={{ gap: 2 }}>
          {data.done.map((t) => row(t))}
          {data.done.length === 0 && <T v="muted">Completed tasks show up here.</T>}
          {data.done.length === doneLimit && (
            <Btn small kind="ghost" title="Show more" onPress={() => { haptic.select(); setDoneLimit(doneLimit + DONE_PAGE); }} />
          )}
        </Card>
      )}
      {actions.sheet}
    </Screen>
  );
}

function Projects({ projects, inbox, onChange }: { projects: Awaited<ReturnType<typeof listProjects>>; inbox: number; onChange: () => void }) {
  const c = useColors();
  const [name, setName] = useState('');
  const add = async () => {
    if (!name.trim()) return;
    await saveProject({ name, color: PROJECT_COLORS[projects.length % PROJECT_COLORS.length] });
    haptic.success();
    setName('');
    onChange();
  };
  const row = (key: string, label: string, color: string, count: number, id: string) => (
    <Press key={key} scaleTo={0.98} accessibilityLabel={`${label}${count ? `, ${count} open` : ''}`} onPress={() => router.push({ pathname: '/tasks/project', params: { id } })}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12 }}>
      <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: color }} />
      <T style={{ flex: 1 }} numberOfLines={1}>{label}</T>
      {count ? <T v="small">{`${count}`}</T> : null}
      <Ionicons name="chevron-forward" size={16} color={c.muted} />
    </Press>
  );
  return (
    <Card style={{ gap: 0 }}>
      {row('inbox', 'Inbox (no list)', c.muted, inbox, 'inbox')}
      {projects.map((p) => row(p.id, p.name, p.color, p.open, p.id))}
      <Row gap={8} style={{ marginTop: 6 }}>
        <TextInput value={name} onChangeText={setName} onSubmitEditing={add} placeholder="New list (College, Personal, Shopping…)" placeholderTextColor={c.muted}
          style={{ flex: 1, color: c.text, fontSize: 15, paddingVertical: 10, borderBottomWidth: 1, borderColor: c.line }} />
        <Pressable onPress={add} disabled={!name.trim()} hitSlop={8} accessibilityLabel="Add list"><Ionicons name="add-circle" size={28} color={name.trim() ? c.accent : c.muted} /></Pressable>
      </Row>
    </Card>
  );
}
