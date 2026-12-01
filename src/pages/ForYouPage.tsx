import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { Gem, SlidersHorizontal, Sparkles, ThumbsUp, TrendingUp } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useGames } from '../context/GamesContext';
import { useAsync } from '../hooks/useAsync';
import { fetchReviewsByUsers } from '../lib/api';
import { forYou, hiddenGems, MIN_REVIEWS_TO_INFER, topRated, trending } from '../lib/scoring';
import { CATEGORY_LABELS, tasteOf, type GameWithStats } from '../types';
import { GameCard, GameGrid } from '../components/GameCard';
import { RadarChart } from '../components/RadarChart';
import { ButtonLink, EmptyState, Notice, PageHeader, Spinner } from '../components/ui';

function Shelf({
  title,
  description,
  icon: Icon,
  games,
}: {
  title: string;
  description: string;
  icon: typeof Sparkles;
  games: GameWithStats[];
}) {
  if (games.length === 0) return null;
  return (
    <section className="mb-12" aria-labelledby={`${title}-heading`}>
      <div className="mb-4">
        <h2 id={`${title}-heading`} className="flex items-center gap-2 text-xl font-bold text-mist-50">
          <Icon className="h-5 w-5 text-lime-400" aria-hidden /> {title}
        </h2>
        <p className="text-sm text-mist-400">{description}</p>
      </div>
      <GameGrid>
        {games.map((g) => <GameCard key={g.id} game={g} />)}
      </GameGrid>
    </section>
  );
}

export default function ForYouPage() {
  const { games, loading, error } = useGames();
  const { profile, userId } = useAuth();
  const mine = useAsync(() => (userId ? fetchReviewsByUsers([userId]) : Promise.resolve([])), [userId]);

  const taste = profile ? tasteOf(profile) : null;
  const picks = useMemo(() => {
    if (!taste) return [];
    const reviewed = new Set((mine.data ?? []).map((r) => r.game_id));
    return forYou(games, taste, { exclude: reviewed, limit: 12 });
  }, [games, taste, mine.data]);

  const tasteIsDefault = taste && Object.values(taste).every((w) => w === 5);
  const canLearn = (mine.data?.length ?? 0) >= MIN_REVIEWS_TO_INFER;

  if (loading) return <Spinner label="Finding games" />;

  return (
    <>
      <PageHeader eyebrow="Taste Match" title={profile ? `Picked for ${profile.username}` : 'What to play next'}>
        {profile
          ? 'Ranked by how well each game scores on the things you care about. Games you have already reviewed are left out.'
          : 'Community favourites below. Sign in and every game gets a personal score based on what you value.'}
      </PageHeader>
      {error && <Notice>{error}</Notice>}

      {taste ? (
        <div className="mb-12 grid gap-6 lg:grid-cols-[1fr_300px]">
          <div>
            {tasteIsDefault && (
              <div className="mb-6">
                <Notice tone="info">
                  You&apos;re using the default taste (everything matters equally).{' '}
                  {canLearn ? 'PlaySuggest can learn your taste from your reviews in ' : 'Tune it in '}
                  <Link to="/me" className="font-semibold underline">Taste &amp; settings</Link> for sharper picks.
                </Notice>
              </div>
            )}
            {picks.length === 0 ? (
              <EmptyState icon={<Sparkles className="h-6 w-6" />} title="Nothing left to suggest">
                You&apos;ve reviewed everything in the catalogue. Add more games to keep the picks coming.
              </EmptyState>
            ) : (
              <GameGrid>
                {picks.map(({ game, score, reasons }, i) => (
                  <GameCard
                    key={game.id}
                    game={game}
                    personal={score}
                    eager={i < 4}
                    footer={
                      reasons.length > 0 && (
                        <p className="text-xs text-mist-400">
                          {reasons
                            .map((r) => `${r.kind === 'strength' ? '+' : '−'} ${CATEGORY_LABELS[r.category]} ${r.score.toFixed(1)}`)
                            .join('  ·  ')}
                        </p>
                      )
                    }
                  />
                ))}
              </GameGrid>
            )}
          </div>
          <aside className="surface h-fit p-5 lg:sticky lg:top-24">
            <h2 className="text-center font-semibold text-mist-50">Your taste</h2>
            <RadarChart title="Your taste profile" series={[{ label: 'You', scores: taste, colour: '#ff6f9c' }]} size={260} />
            <ButtonLink to="/me" variant="secondary" size="sm" className="mt-2 w-full">
              <SlidersHorizontal className="h-4 w-4" aria-hidden /> Tune my taste
            </ButtonLink>
          </aside>
        </div>
      ) : (
        <div className="mb-12">
          <Notice tone="info">
            <Link to="/signup" className="font-semibold underline">Create a free account</Link> to get personal picks and play with your squad.
          </Notice>
        </div>
      )}

      <Shelf title="Trending" icon={TrendingUp} description="Good scores and plenty of reviews: average × ln(reviews + 1)." games={trending(games, 4)} />
      <Shelf title="Top rated" icon={ThumbsUp} description="The highest review averages." games={topRated(games, 4)} />
      <Shelf title="Hidden gems" icon={Gem} description="Rated 8 or more by fewer than five people." games={hiddenGems(games, 4)} />
    </>
  );
}
