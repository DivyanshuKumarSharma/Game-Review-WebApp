import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRight, Dices, Search, Sparkles, Star, Users } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useGames } from '../context/GamesContext';
import { GameCard, GameGrid } from '../components/GameCard';
import { ButtonLink, EmptyState, Notice, Spinner } from '../components/ui';
import { buttonClass } from '../components/buttonClass';
import { categoryScores, displayScore, personalScore } from '../lib/scoring';
import { tasteOf, type GameWithStats } from '../types';

type Sort = 'newest' | 'top' | 'for-you' | 'title';
const PAGE = 24;

function Hero() {
  const { userId } = useAuth();
  return (
    <section className="relative mb-12 overflow-hidden rounded-3xl border border-ink-700/70 bg-ink-900/60 px-6 py-12 sm:px-12 sm:py-16">
      <div aria-hidden className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-lime-400/20 blur-3xl" />
      <div aria-hidden className="pointer-events-none absolute -bottom-32 right-40 h-64 w-64 rounded-full bg-rose-400/15 blur-3xl" />
      <p className="eyebrow mb-4">Game night, sorted</p>
      <h1 className="max-w-3xl text-4xl font-bold leading-[1.05] text-mist-50 sm:text-6xl">
        What are we playing <span className="text-lime-400">tonight?</span>
      </h1>
      <p className="mt-5 max-w-2xl text-lg text-mist-300">
        Rate the games you play, let PlaySuggest learn what you care about, then let it pick something your whole
        squad will enjoy, on platforms you all own.
      </p>
      <div className="mt-8 flex flex-wrap gap-3">
        {userId ? (
          <>
            <ButtonLink to="/squads" size="lg">
              <Users className="h-5 w-5" aria-hidden /> Pick with my squad
            </ButtonLink>
            <ButtonLink to="/for-you" size="lg" variant="secondary">
              <Sparkles className="h-5 w-5" aria-hidden /> Games for me
            </ButtonLink>
          </>
        ) : (
          <>
            <ButtonLink to="/signup" size="lg">
              Start your squad <ArrowRight className="h-5 w-5" aria-hidden />
            </ButtonLink>
            <a href="#catalogue" className={buttonClass('secondary', 'lg')}>
              Browse games
            </a>
          </>
        )}
      </div>
      <ol className="mt-12 grid gap-4 sm:grid-cols-3">
        {[
          { icon: Star, title: 'Rate what you play', text: 'Five quick sliders: gameplay, graphics, story, sound, value.' },
          { icon: Sparkles, title: 'Get your Taste Match', text: 'Every game gets a personal score based on what you value.' },
          { icon: Dices, title: 'Let the squad decide', text: 'Group picks everyone will like, then vote or spin for it.' },
        ].map(({ icon: Icon, title, text }, i) => (
          <li key={title} className="flex gap-3 rounded-2xl border border-ink-700/60 bg-ink-950/40 p-4">
            <span className="font-display text-2xl font-bold text-ink-500">{i + 1}</span>
            <div>
              <p className="flex items-center gap-2 font-semibold text-mist-50">
                <Icon className="h-4 w-4 text-lime-400" aria-hidden /> {title}
              </p>
              <p className="mt-1 text-sm text-mist-400">{text}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

export function HomePage() {
  const { games, loading, error } = useGames();
  const { profile, userId } = useAuth();
  const [params, setParams] = useSearchParams();
  const [shown, setShown] = useState(PAGE);

  const query = params.get('q') ?? '';
  const genre = params.get('genre') ?? 'All';
  const platform = params.get('platform') ?? 'All';
  const sort = (params.get('sort') as Sort | null) ?? (profile ? 'for-you' : 'newest');

  function update(key: string, value: string, empty: string) {
    const next = new URLSearchParams(params);
    if (value === empty) next.delete(key);
    else next.set(key, value);
    setParams(next, { replace: true });
    setShown(PAGE);
  }

  const personal = useMemo(() => {
    const scores = new Map<string, number>();
    if (!profile) return scores;
    const taste = tasteOf(profile);
    for (const g of games) {
      const s = categoryScores(g);
      if (s) scores.set(g.id, personalScore(s, taste));
    }
    return scores;
  }, [games, profile]);

  const genres = useMemo(() => ['All', ...new Set(games.map((g) => g.genre))].sort((a, b) => (a === 'All' ? -1 : b === 'All' ? 1 : a.localeCompare(b))), [games]);
  const platforms = useMemo(() => {
    const counts = new Map<string, number>();
    for (const g of games) for (const p of g.platform) counts.set(p, (counts.get(p) ?? 0) + 1);
    return ['All', ...[...counts.entries()].sort((a, b) => b[1] - a[1]).map(([p]) => p)];
  }, [games]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = games.filter(
      (g) =>
        (!q || g.title.toLowerCase().includes(q) || g.developer.toLowerCase().includes(q)) &&
        (genre === 'All' || g.genre === genre) &&
        (platform === 'All' || g.platform.includes(platform))
    );
    const score = (g: GameWithStats) => displayScore(g)?.value ?? 0;
    const sorters: Record<Sort, (a: GameWithStats, b: GameWithStats) => number> = {
      newest: (a, b) => b.created_at.localeCompare(a.created_at),
      top: (a, b) => score(b) - score(a),
      'for-you': (a, b) => (personal.get(b.id) ?? 0) - (personal.get(a.id) ?? 0),
      title: (a, b) => a.title.localeCompare(b.title),
    };
    return [...filtered].sort(sorters[sort === 'for-you' && !profile ? 'newest' : sort]);
  }, [games, query, genre, platform, sort, personal, profile]);

  return (
    <>
      <Hero />

      <section id="catalogue" aria-labelledby="catalogue-heading" className="scroll-mt-24">
        <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <h2 id="catalogue-heading" className="text-2xl font-bold text-mist-50">
              The catalogue
            </h2>
            <p className="text-sm text-mist-400">
              {games.length} games{profile ? ', sorted by how well they match your taste' : ''}.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
            <div className="relative col-span-2 sm:w-72">
              <label htmlFor="search" className="sr-only">Search games or developers</label>
              <Search className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-mist-500" aria-hidden />
              <input
                id="search"
                type="search"
                className="input pl-10"
                placeholder="Search games or developers"
                value={query}
                onChange={(e) => update('q', e.target.value, '')}
              />
            </div>
            <label className="sr-only" htmlFor="genre">Genre</label>
            <select id="genre" className="input sm:w-auto" value={genre} onChange={(e) => update('genre', e.target.value, 'All')}>
              {genres.map((g) => <option key={g} value={g}>{g === 'All' ? 'All genres' : g}</option>)}
            </select>
            <label className="sr-only" htmlFor="platform">Platform</label>
            <select id="platform" className="input sm:w-auto" value={platform} onChange={(e) => update('platform', e.target.value, 'All')}>
              {platforms.map((p) => <option key={p} value={p}>{p === 'All' ? 'All platforms' : p}</option>)}
            </select>
            <label className="sr-only" htmlFor="sort">Sort by</label>
            <select id="sort" className="input col-span-2 sm:w-auto" value={sort} onChange={(e) => update('sort', e.target.value, '')}>
              {profile && <option value="for-you">Best match for me</option>}
              <option value="newest">Recently added</option>
              <option value="top">Highest rated</option>
              <option value="title">A–Z</option>
            </select>
          </div>
        </div>

        {error && <Notice>{error}</Notice>}
        {loading ? (
          <Spinner label="Loading games" />
        ) : results.length === 0 ? (
          <EmptyState icon={<Search className="h-6 w-6" />} title="No games match that">
            {userId ? (
              <>
                Can&apos;t find it?{' '}
                <Link to={`/add-game?q=${encodeURIComponent(query)}`} className="font-semibold text-lime-400 underline">
                  Add it from RAWG
                </Link>{' '}
                and it&apos;ll be here for your whole squad.
              </>
            ) : (
              'Try another search, or sign in to add a missing game.'
            )}
          </EmptyState>
        ) : (
          <>
            <GameGrid>
              {results.slice(0, shown).map((game, i) => (
                <GameCard key={game.id} game={game} personal={personal.get(game.id)} eager={i < 4} />
              ))}
            </GameGrid>
            {shown < results.length && (
              <div className="mt-8 flex justify-center">
                <button className={buttonClass('secondary')} onClick={() => setShown((s) => s + PAGE)}>
                  Show more ({results.length - shown} left)
                </button>
              </div>
            )}
          </>
        )}
      </section>
    </>
  );
}
