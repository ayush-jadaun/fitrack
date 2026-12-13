import { memo, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { FlatList, Platform, Pressable, SectionList, TextInput, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { addRecentSearch, clearRecentSearches, recentSearches, searchAll, searchGroup } from '@/database/repositories/search';
import { LABEL, hrefFor, type Kind, type Row } from '@/features/search/query';
import { fmtINR } from '@/features/money/money';
import { dayKey } from '@/database/db';
import { useColors } from '@/components/theme';
import { haptic } from '@/components/motion';
import { GlassHeader, Press, T, type IconName } from '@/components/ui';

const ICON: Record<Kind, IconName> = {
  task: 'checkbox-outline', note: 'create-outline', money: 'wallet-outline', doc: 'document-text-outline', habit: 'repeat',
  workout: 'barbell-outline', exercise: 'fitness-outline', food: 'restaurant-outline', subject: 'school-outline',
};
const PAGE = 20;
const PREVIEW = 5;

const niceDay = (d: string) => {
  if (d === dayKey()) return 'Today';
  const x = new Date(`${d}T00:00:00`);
  return x.toLocaleDateString([], { day: 'numeric', month: 'short', ...(x.getFullYear() !== new Date().getFullYear() ? { year: '2-digit' } : {}) });
};
const metaOf = (kind: Kind, r: Row) =>
  kind === 'money' && r.amount != null ? `${fmtINR(r.amount)} · ${r.day ? niceDay(r.day) : ''}` : r.day ? niceDay(r.day) : r.meta ?? '';

/** One line: icon, title, quiet meta on the right. */
const ResultRow = memo(function ResultRow({ kind, row, onOpen }: { kind: Kind; row: Row; onOpen: (kind: Kind, id: string) => void }) {
  const c = useColors();
  const meta = metaOf(kind, row);
  return (
    <Press onPress={() => onOpen(kind, row.id)} haptics={false} accessibilityLabel={`${LABEL[kind]}: ${row.title}${meta ? `, ${meta}` : ''}`}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48, paddingHorizontal: 16 }}>
      <Ionicons name={ICON[kind]} size={18} color={c.accent} />
      <T numberOfLines={1} style={{ flex: 1 }}>{row.title}</T>
      {meta ? <T v="small" numberOfLines={1} style={{ maxWidth: '45%' }}>{meta}</T> : null}
    </Press>
  );
});

type Group = { kind: Kind; rows: Row[]; total: number };

/** Global search, opened as a sheet from Today's header. Searches every module; tap a hit to jump to it. */
export default function Search() {
  const c = useColors();
  const [q, setQ] = useState('');
  const [groups, setGroups] = useState<Group[] | null>(null);
  const [recent, setRecent] = useState<string[]>([]);
  const [open, setOpen] = useState<Group | null>(null); // "Show all" for one group
  const seq = useRef(0);
  const loading = useRef(false);

  useEffect(() => { recentSearches().then(setRecent); }, []);

  // debounce 150 ms; responses for an older query are dropped
  useEffect(() => {
    const id = ++seq.current;
    if (!q.trim()) return;
    const t = setTimeout(() => {
      searchAll(q, PREVIEW).then((g) => { if (id === seq.current) setGroups(g); }).catch(() => {});
    }, 150);
    return () => clearTimeout(t);
  }, [q]);

  const onOpen = useCallback((kind: Kind, id: string) => {
    haptic.tap();
    addRecentSearch(q).catch(() => {});
    router.back(); // close the sheet first so the destination isn't stacked inside it
    router.push(hrefFor(kind, id) as Href);
  }, [q]);

  const showAll = (g: Group) => {
    haptic.select();
    const id = seq.current;
    searchGroup(g.kind, q, PAGE).then((rows) => { if (id === seq.current) setOpen({ kind: g.kind, rows, total: g.total }); });
  };
  const more = () => {
    if (!open || loading.current || open.rows.length >= open.total) return;
    loading.current = true;
    const id = seq.current;
    searchGroup(open.kind, q, PAGE, open.rows.length)
      .then((rows) => { if (id === seq.current) setOpen((o) => (o && o.kind === open.kind ? { ...o, rows: [...o.rows, ...rows] } : o)); })
      .finally(() => { loading.current = false; });
  };

  const header = (
    <GlassHeader style={{ paddingTop: 14 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: c.surface2, borderRadius: 12, paddingHorizontal: 12, height: 44 }}>
          <Ionicons name="search" size={18} color={c.muted} />
          <TextInput value={q} onChangeText={(t) => { setQ(t); setOpen(null); if (!t.trim()) setGroups(null); }} autoFocus placeholder="Tasks, money, docs, habits, workouts…" placeholderTextColor={c.muted}
            returnKeyType="search" autoCorrect={false} clearButtonMode="while-editing" accessibilityLabel="Search everything"
            onSubmitEditing={() => { if (q.trim()) addRecentSearch(q).then(setRecent).catch(() => {}); }}
            style={{ flex: 1, color: c.text, fontSize: 16, paddingVertical: 0 }} />
        </View>
        <Pressable onPress={() => router.back()} hitSlop={12} accessibilityRole="button" accessibilityLabel="Close search" style={{ minHeight: 44, justifyContent: 'center' }}>
          <T color={c.accent} style={{ fontWeight: '600' }}>Cancel</T>
        </Pressable>
      </View>
    </GlassHeader>
  );

  let body: ReactNode;
  if (!q.trim()) {
    body = (
      <View style={{ paddingTop: 8 }}>
        {recent.length > 0 ? (<>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 8 }}>
            <T v="small">RECENT</T>
            <Pressable hitSlop={16} onPress={() => { haptic.tap(); clearRecentSearches(); setRecent([]); }} accessibilityRole="button" accessibilityLabel="Clear recent searches">
              <T v="small" color={c.accent}>Clear</T>
            </Pressable>
          </View>
          {recent.map((r) => (
            <Press key={r} onPress={() => { setQ(r); setOpen(null); }} haptics={false} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44, paddingHorizontal: 16 }}>
              <Ionicons name="time-outline" size={18} color={c.muted} />
              <T numberOfLines={1} style={{ flex: 1 }}>{r}</T>
              <Ionicons name="arrow-up-outline" size={16} color={c.muted} style={{ transform: [{ rotate: '-45deg' }] }} />
            </Press>
          ))}
        </>) : (
          <View style={{ alignItems: 'center', gap: 8, padding: 32 }}>
            <Ionicons name="search" size={32} color={c.accent} />
            <T v="muted" style={{ textAlign: 'center' }}>Search tasks, spends (by shop, note or amount), documents, habits, workouts, foods and subjects.</T>
          </View>
        )}
      </View>
    );
  } else if (open) {
    body = (
      <FlatList
        data={open.rows}
        keyExtractor={(r) => r.id}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'}
        onEndReached={more}
        onEndReachedThreshold={0.5}
        ListHeaderComponent={
          <Pressable onPress={() => setOpen(null)} hitSlop={8} accessibilityRole="button" accessibilityLabel="Back to all results"
            style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 16, paddingVertical: 12 }}>
            <Ionicons name="chevron-back" size={16} color={c.accent} />
            <T v="small" color={c.accent}>{`ALL RESULTS · ${LABEL[open.kind].toUpperCase()} ${open.total}`}</T>
          </Pressable>
        }
        renderItem={({ item }) => <ResultRow kind={open.kind} row={item} onOpen={onOpen} />}
        contentContainerStyle={{ paddingBottom: 48 }}
      />
    );
  } else if (groups && !groups.length) {
    body = (
      <View style={{ alignItems: 'center', gap: 8, padding: 32 }}>
        <Ionicons name="sad-outline" size={32} color={c.muted} />
        <T v="muted" style={{ textAlign: 'center' }}>{`Nothing matches “${q.trim()}”.`}</T>
      </View>
    );
  } else {
    body = (
      <SectionList
        sections={(groups ?? []).map((g) => ({ ...g, data: g.rows }))}
        keyExtractor={(r, i) => `${r.id}:${i}`}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'}
        stickySectionHeadersEnabled={false}
        renderSectionHeader={({ section }) => (
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4 }}>
            <T v="small">{`${LABEL[section.kind].toUpperCase()} · ${section.total}`}</T>
          </View>
        )}
        renderItem={({ item, section }) => <ResultRow kind={section.kind} row={item} onOpen={onOpen} />}
        renderSectionFooter={({ section }) => section.total > section.rows.length ? (
          <Pressable onPress={() => showAll(section)} hitSlop={6} accessibilityRole="button" style={{ paddingHorizontal: 16, minHeight: 40, justifyContent: 'center' }}>
            <T v="small" color={c.accent}>{`Show all ${section.total} ›`}</T>
          </Pressable>
        ) : null}
        contentContainerStyle={{ paddingBottom: 48 }}
      />
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      {header}
      {body}
    </View>
  );
}
