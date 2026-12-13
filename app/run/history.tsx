import { useCallback, useState } from 'react';
import { FlatList } from 'react-native';
import { Stack, useFocusEffect } from 'expo-router';
import { listRuns } from '@/database/repositories/runs';
import { usePagedSearch } from '@/features/fitness/usePagedSearch';
import { RunRow } from '@/features/running/RunRow';
import { useColors, space } from '@/components/theme';
import { Empty } from '@/components/ui';

/** Every run and walk, newest first, 30 at a time. */
export default function RunHistory() {
  const c = useColors();
  // refetch on focus so a deleted activity disappears on return
  const [focus, setFocus] = useState(0);
  useFocusEffect(useCallback(() => setFocus((n) => n + 1), []));
  const { items, more, loaded } = usePagedSearch((limit, offset) => listRuns(limit, offset), [focus]);
  return (
    <>
      <Stack.Screen options={{ title: 'Activities' }} />
      <FlatList style={{ flex: 1, backgroundColor: c.bg }} contentContainerStyle={{ padding: space.lg, gap: space.md, paddingBottom: 48 }}
        data={items} keyExtractor={(r) => r.id} renderItem={({ item }) => <RunRow r={item} />}
        onEndReached={more} onEndReachedThreshold={0.5} initialNumToRender={10} windowSize={7}
        ListEmptyComponent={loaded ? <Empty text="Your runs and walks will show up here." /> : undefined} />
    </>
  );
}
