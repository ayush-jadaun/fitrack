import { memo, useCallback, useRef, useState, type ReactElement } from 'react';
import { FlatList, Pressable, TextInput, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import Swipeable from 'react-native-gesture-handler/ReanimatedSwipeable';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { deleteNote, listNotes, togglePin, type Note } from '@/database/repositories/notes';
import { editedAgo, excerpt, moodEmoji, noteTitle, type NoteFilter } from '@/features/tasks/notes';
import { useColors } from '../theme';
import { haptic } from '../motion';
import { toast } from '../undo';
import { Card, Press, Row, T } from '../ui';
import { Tag } from '../nm/tag';
import { ActionSheet } from '../nm/action-sheet';
import { Illustration } from '../art/Illustration';

const PAGE = 30;
const FILTERS: { key: NoteFilter; label: string }[] = [{ key: 'all', label: 'All' }, { key: 'note', label: 'Notes' }, { key: 'summary', label: 'Summaries' }];

/** Notes view of the Tasks tab: search, All/Notes/Summaries, paged list. Tap opens, swipe left deletes, hold for Pin/Delete (Undo). */
export function NotesList({ header }: { header: ReactElement }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<NoteFilter>('all');
  const [rows, setRows] = useState<Note[] | null>(null);
  const [more, setMore] = useState(true);
  const [held, setHeld] = useState<Note | null>(null);
  const shown = useRef(0);
  const seq = useRef(0);

  // reload from the top, keeping as many rows as were showing (coming back from the editor keeps your place)
  const load = useCallback(() => {
    const id = ++seq.current;
    const limit = Math.max(PAGE, shown.current);
    listNotes({ q, kind: filter, limit }).then((r) => {
      if (id !== seq.current) return;
      shown.current = r.length;
      setRows(r);
      setMore(r.length === limit);
    }).catch((e) => console.warn('notes', e));
  }, [q, filter]);
  useFocusEffect(load); // also re-runs when the search or filter changes
  const reset = () => { shown.current = 0; };

  const next = () => {
    if (!rows || !more) return;
    const id = ++seq.current;
    listNotes({ q, kind: filter, limit: PAGE, offset: rows.length }).then((r) => {
      if (id !== seq.current) return;
      shown.current = rows.length + r.length;
      setRows([...rows, ...r]);
      setMore(r.length === PAGE);
    }).catch(() => {});
  };

  const remove = useCallback(async (n: Note) => {
    haptic.heavy();
    const undo = await deleteNote(n.id);
    load();
    toast(`Deleted "${noteTitle(n)}"`, async () => { await undo(); load(); });
  }, [load]);
  const pin = async (n: Note) => { haptic.select(); await togglePin(n.id); load(); };
  const onHold = useCallback((n: Note) => { haptic.select(); setHeld(n); }, []);

  const top = (
    <View style={{ gap: 12, paddingBottom: 12 }}>
      {header}
      <Row gap={8} style={{ backgroundColor: c.surface, borderRadius: 12, paddingHorizontal: 12 }}>
        <Ionicons name="search" size={16} color={c.muted} />
        <TextInput value={q} onChangeText={(v) => { reset(); setQ(v); }} placeholder="Search notes" placeholderTextColor={c.muted} returnKeyType="search" autoCorrect={false}
          style={{ flex: 1, color: c.text, fontSize: 15, paddingVertical: 10 }} />
        {q ? <Pressable onPress={() => { reset(); setQ(''); }} hitSlop={10} accessibilityLabel="Clear search"><Ionicons name="close-circle" size={18} color={c.muted} /></Pressable> : null}
      </Row>
      <Row gap={6}>
        {FILTERS.map((x) => <Tag key={x.key} label={x.label} selected={filter === x.key} onPress={() => { haptic.select(); reset(); setFilter(x.key); }} />)}
      </Row>
      <Press onPress={() => router.push({ pathname: '/tasks/note/[id]', params: { id: 'new' } })} accessibilityLabel="New note"
        style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10 }}>
        <Ionicons name="add-circle" size={24} color={c.accent} />
        <T color={c.accent} style={{ fontWeight: '700' }}>New note</T>
      </Press>
    </View>
  );

  return (
    <>
      <FlatList
        data={rows ?? []}
        keyExtractor={(n) => n.id}
        renderItem={({ item }) => <NoteRow n={item} onDelete={remove} onHold={onHold} />}
        ItemSeparatorComponent={Gap}
        ListHeaderComponent={top}
        ListEmptyComponent={rows ? (
          <Card style={{ alignItems: 'center', gap: 8, paddingVertical: 24 }}>
            <Illustration name={q ? 'empty' : 'tasks'} size={88} />
            <T v="h3">{q ? 'No notes match' : filter === 'summary' ? 'No summaries yet' : 'No notes yet'}</T>
            <T v="small" style={{ textAlign: 'center' }}>
              {q ? 'Try another word.' : filter === 'summary' ? 'Complete a task from its page to jot how it went.' : 'Ideas, lists, lecture notes: tap New note and start typing.'}
            </T>
          </Card>
        ) : undefined}
        onEndReached={next}
        onEndReachedThreshold={0.5}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 120 }}
        style={{ flex: 1, backgroundColor: c.bg }}
      />
      <ActionSheet isOpen={!!held} onClose={() => setHeld(null)} title={held ? noteTitle(held) : undefined}
        actions={held ? [
          { label: held.pinned ? 'Unpin' : 'Pin to top', onPress: () => pin(held) },
          { label: 'Delete', variant: 'destructive' as const, onPress: () => remove(held) },
        ] : []} />
    </>
  );
}

const Gap = () => <View style={{ height: 8 }} />;

/** Title (or first line), 2-line excerpt, edited time, pin, list colour. Summaries lead with their mood. */
const NoteRow = memo(function NoteRow({ n, onDelete, onHold }: { n: Note; onDelete: (n: Note) => void; onHold: (n: Note) => void }) {
  const c = useColors();
  const ex = excerpt(n);
  const title = noteTitle(n);
  return (
    <Swipeable friction={2} rightThreshold={60} overshootRight={false} onSwipeableOpen={() => onDelete(n)}
      renderRightActions={() => (
        <View style={{ backgroundColor: c.danger, justifyContent: 'center', alignItems: 'flex-end', paddingHorizontal: 18, width: 96, borderRadius: 14 }}>
          <Ionicons name="trash-outline" size={20} color="#fff" />
        </View>
      )}>
      <Pressable onPress={() => router.push({ pathname: '/tasks/note/[id]', params: { id: n.id } })} onLongPress={() => onHold(n)}
        accessibilityLabel={`${n.kind === 'summary' ? 'Summary' : 'Note'}: ${title}`} accessibilityHint="Hold for pin and delete"
        style={({ pressed }) => ({ backgroundColor: c.surface, borderRadius: 14, padding: 14, gap: 4, opacity: pressed ? 0.7 : 1 })}>
        <Row gap={8}>
          {n.project_color ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: n.project_color }} /> : null}
          <T v="h3" numberOfLines={1} style={{ flex: 1 }}>{n.kind === 'summary' ? `${moodEmoji(n.mood)} ${title}`.trim() : title}</T>
          {n.pinned ? <Ionicons name="pin" size={14} color={c.accent} /> : null}
          <T v="small">{editedAgo(n.updated_at)}</T>
        </Row>
        {ex ? <T v="muted" numberOfLines={2}>{ex}</T> : null}
      </Pressable>
    </Swipeable>
  );
});
