import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { fetchGames } from '../lib/api';
import { friendlyError } from '../lib/errors';
import { reportError } from '../lib/monitoring';
import type { GameWithStats } from '../types';

// The catalogue (thousands of games, without descriptions, plus their
// SQL-computed stats) is loaded once and shared by every page, then refreshed
// after a review changes the numbers.

interface GamesContextValue {
  games: GameWithStats[];
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  bySlug: (slug: string) => GameWithStats | undefined;
  byId: (id: string) => GameWithStats | undefined;
}

const GamesContext = createContext<GamesContextValue | undefined>(undefined);

export function GamesProvider({ children }: { children: ReactNode }) {
  const [games, setGames] = useState<GameWithStats[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      setGames(await fetchGames());
      setError(null);
    } catch (e) {
      reportError(e, { where: 'fetchGames' });
      setError(friendlyError(e, "Couldn't load games."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const value = useMemo<GamesContextValue>(() => {
    const slugs = new Map(games.map((g) => [g.slug, g]));
    const ids = new Map(games.map((g) => [g.id, g]));
    return {
      games,
      loading,
      error,
      refresh,
      bySlug: (slug) => slugs.get(slug),
      byId: (id) => ids.get(id),
    };
  }, [games, loading, error, refresh]);

  return <GamesContext.Provider value={value}>{children}</GamesContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useGames() {
  const context = useContext(GamesContext);
  if (!context) throw new Error('useGames must be used inside GamesProvider');
  return context;
}
