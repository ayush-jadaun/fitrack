import { useCallback, useEffect, useRef, useState } from 'react';

const PAGE = 30;

/**
 * Debounced (150 ms), paged search for FlatList: `more` goes on onEndReached.
 * A newer query bumps the generation, so a slow answer to an older one is dropped.
 */
export function usePagedSearch<T>(fetch: (limit: number, offset: number) => Promise<T[]>, deps: unknown[], enabled = true) {
  const [items, setItems] = useState<T[]>([]);
  const [loaded, setLoaded] = useState(false); // first page arrived: lets callers tell "loading" from "empty"
  const gen = useRef(0);
  const done = useRef(false);
  const busy = useRef(false);
  const fetchRef = useRef(fetch);
  const count = useRef(0);
  useEffect(() => { fetchRef.current = fetch; count.current = items.length; });

  useEffect(() => {
    if (!enabled) return;
    const g = ++gen.current;
    const t = setTimeout(() => {
      busy.current = true;
      fetchRef.current(PAGE, 0).then((r) => {
        if (g !== gen.current) return;
        done.current = r.length < PAGE; busy.current = false;
        setItems(r); setLoaded(true);
      }).catch(() => { busy.current = false; });
    }, 150);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, ...deps]);

  const more = useCallback(() => {
    if (done.current || busy.current) return;
    const g = gen.current;
    busy.current = true;
    fetchRef.current(PAGE, count.current).then((r) => {
      if (g !== gen.current) return;
      done.current = r.length < PAGE; busy.current = false;
      setItems((now) => [...now, ...r]);
    }).catch(() => { busy.current = false; });
  }, []);

  return { items, more, loaded };
}
