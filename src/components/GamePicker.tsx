import { useId, useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import type { GameWithStats } from '../types';
import { GameCover } from './GameCover';

/** Accessible type-to-search list for choosing one game from the catalogue. */
export function GamePicker({
  games,
  onPick,
  placeholder = 'Search for a game…',
  exclude,
  label = 'Choose a game',
}: {
  games: GameWithStats[];
  onPick: (game: GameWithStats) => void;
  placeholder?: string;
  exclude?: string[];
  label?: string;
}) {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const listId = useId();

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return games
      .filter((g) => !exclude?.includes(g.id) && g.title.toLowerCase().includes(q))
      .slice(0, 8);
  }, [games, query, exclude]);

  function choose(game: GameWithStats) {
    onPick(game);
    setQuery('');
    setActive(0);
  }

  return (
    <div className="relative">
      <label htmlFor={`${listId}-input`} className="sr-only">
        {label}
      </label>
      <Search className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-mist-500" aria-hidden />
      <input
        id={`${listId}-input`}
        className="input pl-10"
        role="combobox"
        aria-expanded={matches.length > 0}
        aria-controls={listId}
        aria-activedescendant={matches[active] ? `${listId}-${matches[active].id}` : undefined}
        aria-autocomplete="list"
        autoComplete="off"
        value={query}
        placeholder={placeholder}
        onChange={(e) => {
          setQuery(e.target.value);
          setActive(0);
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            setActive((a) => Math.min(a + 1, matches.length - 1));
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setActive((a) => Math.max(a - 1, 0));
          } else if (e.key === 'Enter' && matches[active]) {
            e.preventDefault();
            choose(matches[active]);
          } else if (e.key === 'Escape') {
            setQuery('');
          }
        }}
      />
      {matches.length > 0 && (
        <ul
          id={listId}
          role="listbox"
          className="absolute z-30 mt-2 max-h-80 w-full overflow-auto rounded-xl border border-ink-600 bg-ink-850 p-1 shadow-2xl"
        >
          {matches.map((game, i) => (
            <li
              key={game.id}
              id={`${listId}-${game.id}`}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => {
                e.preventDefault();
                choose(game);
              }}
              onMouseEnter={() => setActive(i)}
              className={`flex cursor-pointer items-center gap-3 rounded-lg p-2 ${i === active ? 'bg-ink-700' : ''}`}
            >
              <GameCover src={game.image_url} title={game.title} className="h-9 w-16 rounded-md" />
              <span className="flex-1 truncate text-sm text-mist-100">{game.title}</span>
              <span className="text-xs text-mist-500">{game.genre}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
