import { useEffect, useRef, useState } from 'react';
import { Dimensions, Pressable, TextInput, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { createNote, deleteNote, getNote, togglePin, updateNote } from '@/database/repositories/notes';
import { addTask, deleteTask, listProjects } from '@/database/repositories/tasks';
import { isBlank, moodEmoji, parseChecks, taskLines, toggleCheck } from '@/features/tasks/notes';
import { validTitle } from '@/features/tasks/logic';
import { reloadAllQueries, useQuery } from '@/hooks/useQuery';
import { useColors } from '@/components/theme';
import { Btn, Card, Item, Loading, Row, Screen, T } from '@/components/ui';
import { Sheet } from '@/components/nm/sheet';
import { Tag } from '@/components/nm/tag';
import { haptic } from '@/components/motion';
import { toast } from '@/components/undo';

type Draft = { title: string; body: string };

/**
 * Note editor (id 'new' = blank note, created on the first character so empty notes never exist).
 * Title + body autosave ~0.4 s after typing stops and on leave. "- [ ] " lines show as tappable checkboxes above.
 */
export default function NoteEditor() {
  const c = useColors();
  const { id, project } = useLocalSearchParams<{ id: string; project?: string }>();
  const [noteId, setNoteId] = useState<string | null>(id === 'new' ? null : id);
  const { data, reload } = useQuery(async () => ({ note: noteId ? await getNote(noteId) : null, projects: await listProjects() }), [noteId]);
  const [f, setF] = useState<Draft | null>(id === 'new' ? { title: '', body: '' } : null);
  const [menu, setMenu] = useState(false);
  const note = data?.note;

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fill the editor once the note has loaded
    if (!f && note) setF({ title: note.title, body: note.body });
  }, [note, f]);

  // Autosave (same pattern as the task screen). Writes are chained so a create can't happen twice.
  const idRef = useRef(noteId);
  const latest = useRef(f);
  const deleted = useRef(false);
  const chain = useRef<Promise<void>>(Promise.resolve());
  const saved = useRef<string | null>(null);
  const pending = useRef<null | (() => void)>(null);
  const persist = (v: Draft) => {
    chain.current = chain.current.then(async () => {
      if (deleted.current) return;
      if (idRef.current) await updateNote(idRef.current, v);
      else if (!isBlank(v.title, v.body)) {
        idRef.current = await createNote({ ...v, project_id: project || null });
        setNoteId(idRef.current);
      }
    }).catch(() => {});
  };
  useEffect(() => {
    latest.current = f;
    if (!f) return;
    const key = JSON.stringify(f);
    if (saved.current === null) { saved.current = key; return; } // the initial fill
    if (key === saved.current) { pending.current = null; return; }
    const run = () => { pending.current = null; saved.current = key; persist(f); };
    pending.current = run;
    const h = setTimeout(run, 400);
    return () => clearTimeout(h);
  }, [f]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => {
    pending.current?.();
    // a note emptied and left behind is removed (nothing to undo)
    const v = latest.current;
    if (v && isBlank(v.title, v.body)) chain.current.then(() => { if (idRef.current && !deleted.current) deleteNote(idRef.current); });
  }, []);

  if (!data || !f) return <Loading />;
  if (id !== 'new' && !note) return <Screen><T v="muted">Note not found.</T></Screen>;
  const checks = parseChecks(f.body);
  const proj = note?.project_id ? data.projects.find((p) => p.id === note.project_id) : null;
  const lines = taskLines(f.body).filter(validTitle);

  const remove = async () => {
    if (!noteId) return;
    setMenu(false);
    deleted.current = true;
    pending.current = null;
    haptic.heavy();
    const undo = await deleteNote(noteId);
    router.back();
    toast('Note deleted', async () => { await undo(); reloadAllQueries(); });
  };
  const move = async (pid: string | null) => {
    if (!noteId) return;
    haptic.select();
    await updateNote(noteId, { project_id: pid });
    reload();
  };
  const toTask = async (line: string) => {
    setMenu(false);
    haptic.success();
    const tid = await addTask({ title: line, project_id: note?.project_id ?? null });
    toast(`Task added: "${line}"`, async () => { await deleteTask(tid); reloadAllQueries(); });
  };

  return (
    <Screen>
      <Stack.Screen options={{
        title: note?.kind === 'summary' ? 'Summary' : 'Note',
        headerRight: noteId ? () => (
          <Pressable onPress={() => { haptic.select(); setMenu(true); }} hitSlop={12} accessibilityRole="button" accessibilityLabel="Note actions">
            <Ionicons name="ellipsis-horizontal" size={22} color={c.text} />
          </Pressable>
        ) : undefined,
      }} />

      <TextInput autoFocus={id === 'new'} value={f.title} onChangeText={(title) => setF({ ...f, title })} placeholder="Title" placeholderTextColor={c.muted}
        multiline submitBehavior="blurAndSubmit" returnKeyType="next" style={{ color: c.text, fontSize: 24, fontWeight: '800' }} />

      {(proj || note?.pinned || note?.kind === 'summary') ? (
        <Row gap={10} style={{ flexWrap: 'wrap', marginTop: -8 }}>
          {note?.pinned ? <Ionicons name="pin" size={14} color={c.accent} /> : null}
          {note?.kind === 'summary' && <T v="small">{`${moodEmoji(note.mood)} Task summary`.trim()}</T>}
          {proj && (
            <Row gap={4}>
              <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: proj.color }} />
              <T v="small">{proj.name}</T>
            </Row>
          )}
          {note?.task_id && (
            <T v="small" color={c.accent} onPress={() => router.push({ pathname: '/tasks/[id]', params: { id: note.task_id! } })}>Open task ›</T>
          )}
        </Row>
      ) : null}

      {checks.length > 0 && (
        <Card style={{ gap: 2 }}>
          {checks.map((ch) => (
            <Pressable key={ch.line} onPress={() => { haptic.tap(); setF({ ...f, body: toggleCheck(f.body, ch.line) }); }}
              accessibilityRole="checkbox" accessibilityState={{ checked: ch.done }} accessibilityLabel={ch.text}>
              <Row gap={10} style={{ paddingVertical: 6 }}>
                <Ionicons name={ch.done ? 'checkbox' : 'square-outline'} size={20} color={ch.done ? c.good : c.muted} />
                <T color={ch.done ? c.muted : c.text} style={ch.done ? { textDecorationLine: 'line-through', flex: 1 } : { flex: 1 }}>{ch.text || ' '}</T>
              </Row>
            </Pressable>
          ))}
        </Card>
      )}

      <TextInput value={f.body} onChangeText={(body) => setF({ ...f, body })} multiline scrollEnabled={false} textAlignVertical="top"
        placeholder={'Start writing…\n\nStart a line with "- [ ] " for a checkbox.'} placeholderTextColor={c.muted}
        style={{ color: c.text, fontSize: 16, lineHeight: 23, minHeight: 280 }} />

      <Sheet visible={menu} onClose={() => setMenu(false)} title="Note" height={Math.round(Dimensions.get('window').height * 0.75)} scrollable>
        <View style={{ gap: 18, paddingBottom: 24 }}>
          <Item icon={note?.pinned ? 'pin' : 'pin-outline'} title={note?.pinned ? 'Unpin' : 'Pin to top'}
            onPress={async () => { if (!noteId) return; await togglePin(noteId); setMenu(false); reload(); }} right={<View />} />
          <View style={{ gap: 8 }}>
            <T v="small">MOVE TO LIST</T>
            <Row gap={6} style={{ flexWrap: 'wrap' }}>
              <Tag label="No list" selected={!note?.project_id} onPress={() => move(null)} />
              {data.projects.map((p) => <Tag key={p.id} label={p.name} selected={note?.project_id === p.id} onPress={() => move(p.id)} />)}
            </Row>
          </View>
          {lines.length > 0 && (
            <View style={{ gap: 2 }}>
              <T v="small">TURN A LINE INTO A TASK</T>
              {lines.map((l, i) => (
                <Pressable key={`${i}-${l}`} onPress={() => toTask(l)} accessibilityLabel={`Create task: ${l}`}>
                  <Row gap={10} style={{ paddingVertical: 10 }}>
                    <Ionicons name="add-circle-outline" size={20} color={c.accent} />
                    <T style={{ flex: 1 }} numberOfLines={2}>{l}</T>
                  </Row>
                </Pressable>
              ))}
            </View>
          )}
          <Btn kind="danger" icon="trash-outline" title="Delete note" onPress={remove} />
        </View>
      </Sheet>
    </Screen>
  );
}
