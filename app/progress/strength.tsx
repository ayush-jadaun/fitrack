import { useMemo, useRef, useState } from 'react';
import { FlatList, View } from 'react-native';
import { Stack } from 'expo-router';
import { strengthList } from '@/database/repositories/workouts';
import { useQuery } from '@/hooks/useQuery';
import { useColors, space } from '@/components/theme';
import { haptic } from '@/components/motion';
import { Empty, Input, Row } from '@/components/ui';
import { Tag } from '@/components/nm/tag';
import { StrengthRow, gainOf } from '@/features/workouts/StrengthRow';

type Sort = 'recent' | 'gain' | 'az';
const SORTS: { key: Sort; label: string }[] = [{ key: 'recent', label: 'Recent' }, { key: 'gain', label: 'Biggest gain' }, { key: 'az', label: 'A–Z' }];

/** Every exercise you've trained: search, sort, tap for its progress. */
export default function StrengthAll() {
  const c = useColors();
  const { data } = useQuery(strengthList);
  const [q, setQ] = useState('');
  const [needle, setNeedle] = useState('');
  const [sort, setSort] = useState<Sort>('recent');
  // the list is already in memory, so "debounce" just delays the filter, keeping typing smooth on long lists
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const onQ = (v: string) => { setQ(v); clearTimeout(timer.current); timer.current = setTimeout(() => setNeedle(v.trim().toLowerCase()), 150); };
  const rows = useMemo(() => {
    const xs = (data ?? []).filter((e) => !needle || e.name.toLowerCase().includes(needle));
    if (sort === 'gain') return [...xs].sort((a, b) => gainOf(b) - gainOf(a));
    if (sort === 'az') return [...xs].sort((a, b) => a.name.localeCompare(b.name));
    return xs; // query is newest-first
  }, [data, needle, sort]);

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Stack.Screen options={{ title: 'Strength progression' }} />
      <View style={{ padding: space.lg, gap: space.sm }}>
        <Input placeholder="Search exercises" value={q} onChangeText={onQ} clearButtonMode="while-editing" />
        <Row gap={6}>{SORTS.map((s) => <Tag key={s.key} label={s.label} selected={sort === s.key} onPress={() => { haptic.select(); setSort(s.key); }} />)}</Row>
      </View>
      <FlatList data={rows} keyExtractor={(e) => e.id} renderItem={({ item }) => <StrengthRow e={item} />}
        contentContainerStyle={{ paddingHorizontal: space.lg, paddingBottom: 48 }} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
        initialNumToRender={15} windowSize={7}
        ListEmptyComponent={data ? <Empty text={needle ? 'No match.' : 'Complete workouts to see per-exercise progress.'} /> : undefined} />
    </View>
  );
}
