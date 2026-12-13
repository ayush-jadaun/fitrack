import { useMemo, useState } from 'react';
import { Pressable, SectionList, View } from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { dayKey } from '@/database/db';
import { listTxns, type TxnRow } from '@/database/repositories/money';
import { fmtINR, monthBounds, shiftMonth, type Kind } from '@/features/money/money';
import { useQuery } from '@/hooks/useQuery';
import { useColors } from '@/components/theme';
import { Input, Loading, Row, Segmented, T } from '@/components/ui';
import { EmptyState } from '@/components/nm/empty-state';
import { haptic } from '@/components/motion';
import { TxnItem, editTxn, useTxnActions } from '@/components/money/TxnItem';

type F = 'all' | 'expense' | 'income' | 'other';
const dayTitle = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' }).toUpperCase();

/** Every entry for a month, grouped by day (virtualised), with search and type filter. ?person= or ?category= narrows it. Hold a row to edit/delete. */
export default function Transactions() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { person, category } = useLocalSearchParams<{ person?: string; category?: string }>();
  const [month, setMonth] = useState(dayKey());
  const [f, setF] = useState<F>('all');
  const [q, setQ] = useState('');
  const { from, to } = monthBounds(month);
  const { data, reload } = useQuery(
    () => listTxns({ from: person ? undefined : from, to: person ? undefined : to, kind: f === 'expense' || f === 'income' ? (f as Kind) : undefined, personId: person, categoryId: category, q: q.trim() || undefined }),
    [from, to, f, q, person, category],
  );
  const actions = useTxnActions(reload);
  const { sections, spent, income } = useMemo(() => {
    const rows = (data ?? []).filter((t) => f !== 'other' || (t.kind !== 'expense' && t.kind !== 'income'));
    const by = new Map<string, TxnRow[]>();
    let spent = 0, income = 0;
    for (const t of rows) {
      const list = by.get(t.day);
      if (list) list.push(t); else by.set(t.day, [t]);
      if (t.kind === 'expense') spent += t.amount_paise; else if (t.kind === 'income') income += t.amount_paise;
    }
    const sections = [...by].map(([day, list]) => ({ day, data: list, spent: list.filter((t) => t.kind === 'expense').reduce((a, t) => a + t.amount_paise, 0) }));
    return { sections, spent, income };
  }, [data, f]);
  const current = month.slice(0, 7) === dayKey().slice(0, 7);
  const shift = (n: number) => { haptic.select(); setMonth(shiftMonth(month, n)); };

  const header = (
    <View style={{ gap: 12, paddingBottom: 8 }}>
      {!person && (
        <Row style={{ justifyContent: 'space-between' }}>
          <Pressable onPress={() => shift(-1)} hitSlop={12} accessibilityLabel="Previous month"><Ionicons name="chevron-back" size={22} color={c.text} /></Pressable>
          <T v="h3">{new Date(`${from}T00:00:00`).toLocaleDateString([], { month: 'long', year: 'numeric' })}</T>
          <Pressable onPress={() => shift(1)} disabled={current} hitSlop={12} accessibilityLabel="Next month"><Ionicons name="chevron-forward" size={22} color={current ? c.line : c.text} /></Pressable>
        </Row>
      )}
      {(spent > 0 || income > 0) && (
        <Row style={{ alignItems: 'flex-end', gap: 20 }}>
          <View><T v="small">SPENT</T><T v="h1">{fmtINR(spent)}</T></View>
          {income > 0 && <View><T v="small">CAME IN</T><T v="h2" color={c.good}>{fmtINR(income)}</T></View>}
        </Row>
      )}
      <Segmented value={f} onChange={(k) => { haptic.select(); setF(k); }}
        options={[{ key: 'all', label: 'All' }, { key: 'expense', label: 'Spent' }, { key: 'income', label: 'Income' }, { key: 'other', label: 'Other' }]} />
      <Input placeholder="Search merchant, note, category" value={q} onChangeText={setQ} />
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Stack.Screen options={{ title: person ? (data?.[0]?.person_name ?? 'Person') : 'Transactions' }} />
      {!data ? <Loading cards={4} /> : (
        <SectionList
          sections={sections}
          keyExtractor={(t) => t.id}
          ListHeaderComponent={header}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          stickySectionHeadersEnabled={false}
          contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 48 }}
          renderSectionHeader={({ section }) => (
            <Row style={{ justifyContent: 'space-between', paddingTop: 14, paddingBottom: 2 }}>
              <T v="small">{dayTitle(section.day)}</T>
              {section.spent > 0 && <T v="small">{`−${fmtINR(section.spent)}`}</T>}
            </Row>
          )}
          renderItem={({ item }) => <TxnItem t={item} showDate={false} onPress={() => editTxn(item)} onLongPress={() => actions.open(item)} />}
          ListEmptyComponent={
            <EmptyState variant="compact" icon={<Ionicons name="receipt-outline" size={28} color={c.muted} />}
              title={q.trim() ? `Nothing matches "${q.trim()}"` : 'Nothing here yet'}
              description={q.trim() ? 'Try a shorter word, or another month.' : 'Entries you add show up here, newest first. Hold one to edit or delete it.'} />
          }
        />
      )}
      {actions.sheet}
    </View>
  );
}
