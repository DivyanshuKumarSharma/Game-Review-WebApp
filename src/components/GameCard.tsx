import { Link } from 'react-router-dom';
import type { GameWithStats } from '../types';
import { displayScore } from '../lib/scoring';
import { GameCover } from './GameCover';
import { CommunityScore, MatchPill } from './Scores';

export function GameCard({
  game,
  personal,
  footer,
  eager,
}: {
  game: GameWithStats;
  personal?: number | null;
  footer?: React.ReactNode;
  eager?: boolean;
}) {
  const score = displayScore(game);
  return (
    <article className="group surface relative flex flex-col overflow-hidden transition-all duration-200 hover:-translate-y-0.5 hover:border-lime-400/50">
      <div className="relative aspect-video overflow-hidden">
        <GameCover
          src={game.image_url}
          title={game.title}
          eager={eager}
          className="h-full w-full transition-transform duration-500 group-hover:scale-105"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-ink-900 via-transparent to-transparent" />
        <div className="absolute right-2 top-2">
          <CommunityScore value={score?.value ?? null} estimated={score?.estimated} count={game.review_count} />
        </div>
      </div>
      <div className="flex flex-1 flex-col gap-2 p-4">
        <h3 className="line-clamp-1 font-display text-lg font-semibold text-mist-50">
          {/* The whole card is clickable through this link's ::after overlay. */}
          <Link to={`/games/${game.slug}`} className="after:absolute after:inset-0 focus-visible:outline-none">
            {game.title}
          </Link>
        </h3>
        <div className="flex flex-wrap items-center gap-2 text-xs text-mist-400">
          <span className="chip">{game.genre}</span>
          <span>
            {game.review_count} review{game.review_count === 1 ? '' : 's'}
          </span>
          {personal != null && (
            <span className="ml-auto">
              <MatchPill score={personal} />
            </span>
          )}
        </div>
        {footer && <div className="relative z-10 mt-auto pt-2">{footer}</div>}
      </div>
    </article>
  );
}

export function GameGrid({ children }: { children: React.ReactNode }) {
  return <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">{children}</div>;
}
