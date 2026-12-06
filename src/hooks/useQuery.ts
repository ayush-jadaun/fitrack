import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';

/** Load data from SQLite whenever the screen gains focus. Analytics always read persisted data. */
export function useQuery<T>(fn: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T | undefined>();
  const reload = useCallback(() => {
    fn().then(setData).catch((e) => console.warn('query failed', e));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useFocusEffect(reload);
  return { data, reload };
}
