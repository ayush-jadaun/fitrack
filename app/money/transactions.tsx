import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { dayKey } from '@/database/db';
import { listTxns } from '@/database/repositories/money';
import { fmtINR, monthBounds, shiftMonth, type Kind } from '@/features/money/money';
import { useQuery } from '@/hooks/useQuery';
import { useColors } from '@/components/theme';
import { Card, Input, Loading, Row, Screen, Segmented, T } from '@/components/ui';
import { TxnItem } from '@/components/money/TxnItem';

type F = 'all' | 'expense' | 'income' | 'other';

/** Every entry for a month, grouped by day, with search and type filter. ?person= or ?category= narrows it. */
export default function Transactions() {
  const c = useColors();
  const { person, category } = useLocalSearchParams<{ person?: string; category?: string }>();
  const [month, setMonth] = useState(dayKey());
  const [f, setF] = useState<F>('all');
  const [q, setQ] = useState('');
  const { from, to } = monthBounds(month);
  const { data } = useQuery(
    () => listTxns({ from: person ? undefined : from, to: person ? undefined : to, kind: f === 'expense' || f === 'income' ? (f as Kind) : undefined, personId: person, categoryId: category, q: q.trim() || undefined }),
    [from, to, f, q, person, category],
  );
  const rows = (data ?? []).filter((t) => f !== 'other' || (t.kind !== 'expense' && t.kind !== 'income'));
  const days = [...new Set(rows.map((t) => t.day))];
  const current = month.slice(0, 7) === dayKey().slice(0, 7);

  return (
    <Screen>
      <Stack.Screen options={{ title: person ? (rows[0]?.person_name ?? 'Person') : 'Transactions' }} />
      {!person && (
        <Row style={{ justifyContent: 'space-between' }}>
          <Pressable onPress={() => setMonth(shiftMonth(month, -1))} hitSlop={12}><Ionicons name="chevron-back" size={22} color={c.text} /></Pressable>
          <T v="h3">{new Date(`${from}T00:00:00`).toLocaleDateString([], { month: 'long', year: 'numeric' })}</T>
          <Pressable onPress={() => !current && setMonth(shiftMonth(month, 1))} hitSlop={12}><Ionicons name="chevron-forward" size={22} color={current ? c.line : c.text} /></Pressable>
        </Row>
      )}
      <Segmented value={f} onChange={setF} options={[{ key: 'all', label: 'All' }, { key: 'expense', label: 'Spent' }, { key: 'income', label: 'Income' }, { key: 'other', label: 'Other' }]} />
      <Input placeholder="Search merchant, note, category" value={q} onChangeText={setQ} />
      {!data ? <Loading /> : days.length === 0 ? <T v="muted">Nothing here.</T> : days.map((d) => {
        const list = rows.filter((t) => t.day === d);
        const spent = list.filter((t) => t.kind === 'expense').reduce((a, t) => a + t.amount_paise, 0);
        return (
          <Card key={d} style={{ gap: 0 }}>
            <Row style={{ justifyContent: 'space-between', marginBottom: 4 }}>
              <T v="small">{new Date(`${d}T00:00:00`).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' }).toUpperCase()}</T>
              {spent > 0 && <T v="small">{`−${fmtINR(spent)}`}</T>}
            </Row>
            <View>{list.map((t) => <TxnItem key={t.id} t={t} showDate={false} onPress={() => router.push({ pathname: '/money/add', params: { id: t.id } })} />)}</View>
          </Card>
        );
      })}
    </Screen>
  );
}
