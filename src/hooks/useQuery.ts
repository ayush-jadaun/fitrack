import { useCallback, useEffect, useState } from 'react';
import { useFocusEffect } from 'expo-router';

const mounted = new Set<() => void>();

/** Re-run every mounted query: data changed outside the UI (home-screen widget or Siri taps applied on resume). */
export const reloadAllQueries = () => mounted.forEach((reload) => reload());

/** Load data from SQLite whenever the screen gains focus. Analytics always read persisted data. */
export function useQuery<T>(fn: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T | undefined>();
  const reload = useCallback(() => {
    fn().then(setData).catch((e) => console.warn('query failed', e));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useFocusEffect(reload);
  useEffect(() => {
    mounted.add(reload);
    return () => { mounted.delete(reload); };
  }, [reload]);
  return { data, reload };
}
