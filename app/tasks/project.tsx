import { useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { PROJECT_COLORS, deleteProject, listProjects, projectTasks, saveProject } from '@/database/repositories/tasks';
import { compareTasks } from '@/features/tasks/logic';
import { useQuery } from '@/hooks/useQuery';
import { useColors } from '@/components/theme';
import { Card, Loading, Row, Screen, T } from '@/components/ui';
import { Alert } from '@/components/Dialog';
import { Button } from '@/components/nm/button';
import { TaskRow } from '@/components/tasks/TaskRow';
import { QuickAddTask } from '@/components/tasks/QuickAddTask';

/** One list (or the Inbox = tasks without a list): its open tasks, quick add into it, rename/colour/delete. */
export default function ProjectScreen() {
  const c = useColors();
  const { id } = useLocalSearchParams<{ id: string }>();
  const inbox = id === 'inbox';
  const { data, reload } = useQuery(async () => {
    const [tasks, projects] = await Promise.all([projectTasks(inbox ? null : id), listProjects()]);
    return { tasks: tasks.sort(compareTasks), project: projects.find((p) => p.id === id) ?? null };
  }, [id]);
  const [name, setName] = useState<string | null>(null);
  if (!data) return <Loading />;
  const p = data.project;
  if (!inbox && !p) return <Screen><T v="muted">List not found.</T></Screen>;
  const title = inbox ? 'Inbox' : p!.name;

  return (
    <Screen>
      <Stack.Screen options={{ title }} />
      {!inbox && (
        <Card style={{ gap: 10 }}>
          <TextInput value={name ?? p!.name} onChangeText={setName} placeholderTextColor={c.muted}
            onEndEditing={() => { if (name?.trim() && name !== p!.name) saveProject({ id: p!.id, name, color: p!.color }).then(reload); }}
            style={{ color: c.text, fontSize: 20, fontWeight: '700' }} />
          <Row gap={8} style={{ flexWrap: 'wrap' }}>
            {PROJECT_COLORS.map((col) => (
              <Pressable key={col} onPress={() => saveProject({ id: p!.id, name: name ?? p!.name, color: col }).then(reload)} accessibilityLabel={`Colour ${col}`}
                style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: col, borderWidth: p!.color === col ? 3 : 0, borderColor: c.text }} />
            ))}
          </Row>
        </Card>
      )}
      <QuickAddTask onAdded={reload} projectId={inbox ? null : id} placeholder={`Add to ${title}…`} />
      <Card style={{ gap: 2 }}>
        {data.tasks.map((t) => <TaskRow key={t.id} task={t} onChange={reload} showProject={false} />)}
        {data.tasks.length === 0 && <T v="muted">No open tasks here.</T>}
      </Card>
      {!inbox && (
        <View style={{ marginTop: 8 }}>
          <Button variant="ghost" fullWidth onPress={() => Alert.alert(`Delete "${p!.name}"?`, 'Its tasks move to the Inbox.', [
            { text: 'Cancel' }, { text: 'Delete', style: 'destructive', onPress: () => deleteProject(p!.id).then(() => router.back()) },
          ])}>Delete list</Button>
        </View>
      )}
    </Screen>
  );
}
