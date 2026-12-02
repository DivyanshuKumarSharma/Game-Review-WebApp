import { useCallback, useEffect, useRef, useState, type DependencyList } from 'react';
import { friendlyError } from '../lib/errors';
import { reportError } from '../lib/monitoring';

export interface AsyncState<T> {
  data: T | undefined;
  loading: boolean;
  error: string | null;
  reload: () => Promise<void>;
  setData: (value: T) => void;
}

/** Runs `load` when `deps` change, ignoring results from stale runs. */
export function useAsync<T>(load: () => Promise<T>, deps: DependencyList): AsyncState<T> {
  const [data, setData] = useState<T>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const run = useRef(0);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const loader = useCallback(load, deps);

  const reload = useCallback(async () => {
    const id = ++run.current;
    setLoading(true);
    try {
      const value = await loader();
      if (id === run.current) {
        setData(value);
        setError(null);
      }
    } catch (e) {
      reportError(e);
      if (id === run.current) setError(friendlyError(e));
    } finally {
      if (id === run.current) setLoading(false);
    }
  }, [loader]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { data, loading, error, reload, setData };
}
