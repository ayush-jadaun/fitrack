import { useCallback, useState } from 'react';
import { FlatList } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { latestValue } from '@/database/repositories/body';
import { listWorkouts } from '@/database/repositories/workouts';
import { usePagedSearch } from '@/features/fitness/usePagedSearch';
import { useQuery } from '@/hooks/useQuery';
import { useColors, space } from '@/components/theme';
import { Empty } from '@/components/ui';
import { WorkoutRow } from '@/components/WorkoutRow';

/** Every finished workout, newest first, 30 at a time. */
export default function History() {
  const c = useColors();
  // refetch on focus so an edit or delete in the detail screen shows on return
  const [focus, setFocus] = useState(0);
  useFocusEffect(useCallback(() => setFocus((n) => n + 1), []));
  const { items, more, loaded } = usePagedSearch((limit, offset) => listWorkouts(limit, 0, 8.64e15, offset), [focus]);
  const { data: kg = null } = useQuery(() => latestValue('weight'));
  return (
    <FlatList style={{ flex: 1, backgroundColor: c.bg }} contentContainerStyle={{ padding: space.lg, gap: space.md, paddingBottom: 48 }}
      data={items} keyExtractor={(w) => w.id} renderItem={({ item }) => <WorkoutRow w={item} kg={kg} />}
      onEndReached={more} onEndReachedThreshold={0.5} initialNumToRender={10} windowSize={7}
      ListEmptyComponent={loaded ? <Empty text="Finished workouts appear here." /> : undefined} />
  );
}
