import { Link } from 'react-router-dom';
import { Award, Info, Medal, Trophy } from 'lucide-react';
import { useGames } from '../context/GamesContext';
import { leaderboard, LEADERBOARD_CONFIDENCE } from '../lib/scoring';
import { GameCover } from '../components/GameCover';
import { EmptyState, Notice, PageHeader, Spinner } from '../components/ui';

const PODIUM = [
  { icon: Trophy, colour: 'text-amber-400', ring: 'border-amber-400/50' },
  { icon: Medal, colour: 'text-mist-300', ring: 'border-mist-300/40' },
  { icon: Award, colour: 'text-rose-300', ring: 'border-rose-300/40' },
];

export default function LeaderboardPage() {
  const { games, loading, error } = useGames();
  const board = leaderboard(games);

  if (loading) return <Spinner label="Loading leaderboard" />;

  return (
    <>
      <PageHeader eyebrow="Leaderboard" title="The community's best">
        Ranked by a Bayesian average: a game's score is pulled toward the site average until it has about{' '}
        {LEADERBOARD_CONFIDENCE} reviews, so one 10/10 can&apos;t take first place.
      </PageHeader>
      {error && <Notice>{error}</Notice>}

      {board.length === 0 ? (
        <EmptyState icon={<Trophy className="h-6 w-6" />} title="No reviews yet">
          The leaderboard fills up as people review games.
        </EmptyState>
      ) : (
        <>
          <ol className="mb-10 grid gap-5 md:grid-cols-3">
            {board.slice(0, 3).map(({ game, weighted, rank }, i) => {
              const { icon: Icon, colour, ring } = PODIUM[i];
              return (
                <li key={game.id} className={`surface group relative overflow-hidden border ${ring}`}>
                  <GameCover src={game.image_url} title={game.title} eager className="aspect-video w-full" />
                  <div className="p-5">
                    <div className="flex items-center justify-between">
                      <Icon className={`h-7 w-7 ${colour}`} aria-label={`Rank ${rank}`} />
                      <span className="font-display text-3xl font-bold text-mist-50">{weighted.toFixed(2)}</span>
                    </div>
                    <h2 className="mt-3 font-display text-lg font-semibold">
                      <Link to={`/games/${game.slug}`} className="after:absolute after:inset-0 hover:text-lime-400">
                        {game.title}
                      </Link>
                    </h2>
                    <p className="text-sm text-mist-400">
                      {Number(game.avg_rating).toFixed(1)} average from {game.review_count} review{game.review_count === 1 ? '' : 's'}
                    </p>
                  </div>
                </li>
              );
            })}
          </ol>

          <div className="surface overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-sm">
              <caption className="sr-only">All ranked games</caption>
              <thead className="border-b border-ink-700 text-xs uppercase tracking-wider text-mist-500">
                <tr>
                  <th scope="col" className="px-5 py-3">Rank</th>
                  <th scope="col" className="px-5 py-3">Game</th>
                  <th scope="col" className="px-5 py-3 text-right">
                    <span className="inline-flex items-center gap-1" title="Bayesian average used for ranking">
                      Score <Info className="h-3 w-3" aria-hidden />
                    </span>
                  </th>
                  <th scope="col" className="px-5 py-3 text-right">Average</th>
                  <th scope="col" className="px-5 py-3 text-right">Reviews</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-800">
                {board.map(({ game, weighted, rank }) => (
                  <tr key={game.id} className="hover:bg-ink-850">
                    <td className="px-5 py-3 font-display font-bold text-mist-400">#{rank}</td>
                    <td className="px-5 py-3">
                      <Link to={`/games/${game.slug}`} className="flex items-center gap-3 font-medium text-mist-50 hover:text-lime-400">
                        <GameCover src={game.image_url} title={game.title} className="h-10 w-16 rounded-md" />
                        {game.title}
                      </Link>
                    </td>
                    <td className="px-5 py-3 text-right font-display font-bold text-lime-400">{weighted.toFixed(2)}</td>
                    <td className="px-5 py-3 text-right text-mist-300">{Number(game.avg_rating).toFixed(1)}</td>
                    <td className="px-5 py-3 text-right text-mist-400">{game.review_count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </>
  );
}
