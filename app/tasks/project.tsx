import { useMemo, useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { PROJECT_COLORS, boardTasks, deleteProject, listProjects, projectTasks, saveProject } from '@/database/repositories/tasks';
import { compareTasks } from '@/features/tasks/logic';
import { useQuery } from '@/hooks/useQuery';
import { useColors } from '@/components/theme';
import { Card, Loading, Row, Screen, T } from '@/components/ui';
import { Button } from '@/components/nm/button';
import { haptic } from '@/components/motion';
import { toast } from '@/components/undo';
import { TaskRow, useTaskActions } from '@/components/tasks/TaskRow';
import { QuickAddTask } from '@/components/tasks/QuickAddTask';
import { LayoutToggle, TaskBoard, useTaskLayout } from '@/components/tasks/TaskBoard';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

/** One list (or the Inbox = tasks without a list): its open tasks, quick add into it, rename/colour (behind Edit), delete with Undo. */
export default function ProjectScreen() {
  const c = useColors();
  const { id } = useLocalSearchParams<{ id: string }>();
  const inbox = id === 'inbox';
  const insets = useSafeAreaInsets();
  const l = useTaskLayout(`list.${id}`);
  const board = l.layout === 'board';
  const { data, reload } = useQuery(async () => {
    const [tasks, projects] = await Promise.all([board ? boardTasks(inbox ? null : id) : projectTasks(inbox ? null : id), listProjects()]);
    return { tasks, project: projects.find((p) => p.id === id) ?? null };
  }, [id, board]);
  const tasks = useMemo(() => data?.tasks.filter((t) => !t.done_at).sort(compareTasks) ?? [], [data]);
  const actions = useTaskActions(reload);
  const [name, setName] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  if (!data) return <Loading />;
  const p = data.project;
  if (!inbox && !p) return <Screen><T v="muted">List not found.</T></Screen>;
  const title = inbox ? 'Inbox' : p!.name;

  const remove = async () => {
    haptic.heavy();
    const undo = await deleteProject(p!.id);
    router.back();
    toast(`Deleted "${p!.name}" · tasks moved to Inbox`, undo);
  };

  const header = (
    <Stack.Screen options={{
      title,
      headerRight: inbox ? undefined : () => (
        <Pressable onPress={() => { haptic.select(); setEditing(!editing); }} hitSlop={10}>
          <T v="small" color={c.accent} style={{ fontWeight: '700' }}>{editing ? 'Done' : 'Edit'}</T>
        </Pressable>
      ),
    }} />
  );

  if (board && !editing) {
    return (
      <View style={{ flex: 1, backgroundColor: c.bg, paddingTop: 16, paddingBottom: insets.bottom + 16, gap: 12 }}>
        {header}
        <View style={{ paddingHorizontal: 16 }}><LayoutToggle l={l} projectGrouping={false} /></View>
        <TaskBoard tasks={data.tasks} by={l.group === 'project' ? 'stage' : l.group} projects={[]} projectId={inbox ? null : id} onChange={reload} />
      </View>
    );
  }

  return (
    <Screen>
      {header}
      <LayoutToggle l={l} projectGrouping={false} />
      {editing && p && (
        <Card style={{ gap: 10 }}>
          <TextInput value={name ?? p.name} onChangeText={setName} placeholderTextColor={c.muted}
            onEndEditing={() => { if (name?.trim() && name !== p.name) saveProject({ id: p.id, name, color: p.color }).then(reload); }}
            style={{ color: c.text, fontSize: 20, fontWeight: '700' }} />
          <Row gap={8} style={{ flexWrap: 'wrap' }}>
            {PROJECT_COLORS.map((col) => (
              <Pressable key={col} onPress={() => { haptic.select(); saveProject({ id: p.id, name: name ?? p.name, color: col }).then(reload); }} accessibilityLabel={`Colour ${col}`}
                style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: col, borderWidth: p.color === col ? 3 : 0, borderColor: c.text }} />
            ))}
          </Row>
          <Button variant="ghost" fullWidth color={c.danger} onPress={remove}>Delete list</Button>
        </Card>
      )}
      <QuickAddTask onAdded={reload} projectId={inbox ? null : id} placeholder={`Add to ${title}…`} />
      <Card style={{ gap: 2 }}>
        {tasks.map((t) => <TaskRow key={t.id} task={t} onChange={reload} onLongPress={actions.open} showProject={false} />)}
        {tasks.length === 0 && <T v="muted">All done here. Add the next one above.</T>}
      </Card>
      {actions.sheet}
    </Screen>
  );
}
