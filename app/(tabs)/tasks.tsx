import { useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { dayKey } from '@/database/db';
import { PROJECT_COLORS, doneTasks, listProjects, openTasks, saveProject } from '@/database/repositories/tasks';
import { dueLabel, groupToday, groupUpcoming } from '@/features/tasks/logic';
import { useQuery } from '@/hooks/useQuery';
import { useColors } from '@/components/theme';
import { Card, Info, Loading, Row, Screen, Segmented, T } from '@/components/ui';
import { TaskRow } from '@/components/tasks/TaskRow';
import { QuickAddTask } from '@/components/tasks/QuickAddTask';

type View_ = 'today' | 'upcoming' | 'projects' | 'done';

/** Tasks: Today (overdue + today), Upcoming (7 days), Projects (lists), Done. Natural-language quick add on top. */
export default function TasksTab() {
  const c = useColors();
  const [view, setView] = useState<View_>('today');
  const { data, reload } = useQuery(async () => {
    const [open, projects, done] = await Promise.all([openTasks(), listProjects(), view === 'done' ? doneTasks() : Promise.resolve([])]);
    return { open, projects, done };
  }, [view]);
  if (!data) return <Loading />;
  const today = dayKey();
  const { overdue, today: due } = groupToday(data.open, today);
  const inbox = data.open.filter((t) => !t.project_id).length;

  return (
    <Screen>
      <Row style={{ justifyContent: 'space-between' }}>
        <View style={{ flex: 1 }}><Segmented value={view} onChange={setView} options={[
          { key: 'today', label: 'Today' }, { key: 'upcoming', label: 'Upcoming' }, { key: 'projects', label: 'Lists' }, { key: 'done', label: 'Done' },
        ]} /></View>
        <Info title="Quick add" text={'Type naturally and Kaizen picks out the details:\n\n• Dates: today, tomorrow, fri, next mon, 15 jan, in 3 days\n• Time: 9am, 6:30pm, 18:00 (adds a reminder)\n• Priority: p1 (urgent) … p4\n• List: #College\n• Repeat: daily, every weekday, every mon and thu, every month, every 2 weeks\n\nExample: "Pay rent 1 jan 10am p1 #Home every month"'} />
      </Row>

      {view !== 'done' && <QuickAddTask onAdded={reload} defaultDay={view === 'today' ? today : undefined} />}

      {view === 'today' && (
        <>
          {overdue.length > 0 && (
            <Card style={{ gap: 2 }}>
              <T v="small" color={c.danger}>{`OVERDUE · ${overdue.length}`}</T>
              {overdue.map((t) => <TaskRow key={t.id} task={t} onChange={reload} />)}
            </Card>
          )}
          <Card style={{ gap: 2 }}>
            <T v="small">{`TODAY · ${due.length}`}</T>
            {due.map((t) => <TaskRow key={t.id} task={t} onChange={reload} />)}
            {due.length === 0 && <T v="muted">{overdue.length ? 'Clear the overdue ones first.' : 'Nothing due today. Enjoy it, or plan tomorrow.'}</T>}
          </Card>
        </>
      )}

      {view === 'upcoming' && groupUpcoming(data.open, today).map((g) => (
        <Card key={g.day} style={{ gap: 2 }}>
          <T v="small" color={g.tasks.length ? c.text : c.muted}>{`${dueLabel(g.day, null, today).toUpperCase()} · ${new Date(g.day + 'T00:00').toLocaleDateString([], { day: 'numeric', month: 'short' })}`}</T>
          {g.tasks.map((t) => <TaskRow key={t.id} task={t} onChange={reload} />)}
        </Card>
      ))}

      {view === 'projects' && <Projects projects={data.projects} inbox={inbox} onChange={reload} />}

      {view === 'done' && (
        <Card style={{ gap: 2 }}>
          {data.done.map((t) => <TaskRow key={t.id} task={t} onChange={reload} />)}
          {data.done.length === 0 && <T v="muted">Completed tasks show up here.</T>}
        </Card>
      )}
    </Screen>
  );
}

function Projects({ projects, inbox, onChange }: { projects: Awaited<ReturnType<typeof listProjects>>; inbox: number; onChange: () => void }) {
  const c = useColors();
  const [name, setName] = useState('');
  const add = async () => {
    if (!name.trim()) return;
    await saveProject({ name, color: PROJECT_COLORS[projects.length % PROJECT_COLORS.length] });
    setName('');
    onChange();
  };
  const row = (key: string, label: string, color: string, count: number, id: string) => (
    <Pressable key={key} onPress={() => router.push({ pathname: '/tasks/project', params: { id } })}>
      <Row style={{ justifyContent: 'space-between', paddingVertical: 10 }}>
        <Row gap={10}><View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: color }} /><T>{label}</T></Row>
        <Row gap={6}><T v="small">{count ? `${count}` : ''}</T><Ionicons name="chevron-forward" size={16} color={c.muted} /></Row>
      </Row>
    </Pressable>
  );
  return (
    <Card style={{ gap: 0 }}>
      {row('inbox', 'Inbox (no list)', c.muted, inbox, 'inbox')}
      {projects.map((p) => row(p.id, p.name, p.color, p.open, p.id))}
      <Row gap={8} style={{ marginTop: 6 }}>
        <TextInput value={name} onChangeText={setName} onSubmitEditing={add} placeholder="New list (College, Personal, Shopping…)" placeholderTextColor={c.muted}
          style={{ flex: 1, color: c.text, fontSize: 15, paddingVertical: 10, borderBottomWidth: 1, borderColor: c.line }} />
        <Pressable onPress={add} hitSlop={8} accessibilityLabel="Add list"><Ionicons name="add-circle" size={28} color={name.trim() ? c.accent : c.muted} /></Pressable>
      </Row>
    </Card>
  );
}
