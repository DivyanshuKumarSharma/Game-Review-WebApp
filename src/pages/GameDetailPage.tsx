import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Calendar, Layers, Pencil, Swords, Trash2, Users } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useGames } from '../context/GamesContext';
import { useAsync } from '../hooks/useAsync';
import { deleteReview, fetchGameBySlug, fetchReviews, fetchSquadmateIds } from '../lib/api';
import { friendlyError } from '../lib/errors';
import { formatDate } from '../lib/format';
import { categoryScores, displayScore, matchReasons, personalScore } from '../lib/scoring';
import { CATEGORY_LABELS, tasteOf, type Review } from '../types';
import { GameCover } from '../components/GameCover';
import { RadarChart, RadarLegend, type RadarSeries } from '../components/RadarChart';
import { ReviewForm } from '../components/ReviewForm';
import { CommunityScore, MatchRing } from '../components/Scores';
import { Avatar, Button, ButtonLink, EmptyState, Notice, Spinner } from '../components/ui';
import NotFoundPage from './NotFoundPage';

/** Older RAWG imports stored the slug as the description; don't show that. */
function realDescription(description: string) {
  return description && !/^[a-z0-9-]+$/.test(description) ? description : '';
}

function ReviewItem({
  review,
  mine,
  squadmate,
  canModerate,
  onEdit,
  onDelete,
}: {
  review: Review;
  mine: boolean;
  squadmate: boolean;
  canModerate: boolean;
  onEdit: () => void;
  onDelete: () => void;
}) {
  return (
    <li className={`rounded-2xl border p-5 ${mine ? 'border-lime-400/40 bg-lime-400/5' : 'border-ink-700/60 bg-ink-950/30'}`}>
      <div className="flex flex-wrap items-center gap-3">
        <Avatar name={review.user_name} />
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-2 font-medium text-mist-50">
            {review.user_id ? (
              <Link to={`/u/${review.user_name}`} className="hover:text-lime-400">{review.user_name}</Link>
            ) : (
              <span>{review.user_name}</span>
            )}
            {mine && <span className="chip border-lime-400/40 text-lime-300">You</span>}
            {squadmate && !mine && <span className="chip border-sky-400/40 text-sky-300"><Users className="h-3 w-3" aria-hidden /> Squad</span>}
            {!review.user_id && <span className="chip">Guest</span>}
          </p>
          <p className="text-xs text-mist-500">
            {formatDate(review.created_at)}
            {review.updated_at && ' · edited'}
          </p>
        </div>
        <span className="rounded-xl bg-ink-800 px-3 py-1 font-display text-xl font-bold text-lime-400" aria-label={`Rated ${review.rating} out of 10`}>
          {review.rating}
        </span>
      </div>
      <h3 className="mt-4 font-semibold text-mist-50">{review.title}</h3>
      {review.content && <p className="mt-1 whitespace-pre-line text-mist-300">{review.content}</p>}
      <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-mist-500">
        {(['gameplay', 'graphics', 'story', 'sound', 'value'] as const).map((c) => (
          <span key={c}>
            {CATEGORY_LABELS[c]} <span className="font-semibold text-mist-300">{review[`${c}_rating`]}</span>
          </span>
        ))}
      </p>
      {(mine || canModerate) && (
        <div className="mt-4 flex gap-2">
          {mine && (
            <Button size="sm" variant="secondary" onClick={onEdit}>
              <Pencil className="h-3.5 w-3.5" aria-hidden /> Edit
            </Button>
          )}
          <Button size="sm" variant="danger" onClick={onDelete}>
            <Trash2 className="h-3.5 w-3.5" aria-hidden /> {mine ? 'Delete' : 'Remove (admin)'}
          </Button>
        </div>
      )}
    </li>
  );
}

export default function GameDetailPage() {
  const { slug = '' } = useParams();
  const { bySlug, refresh: refreshGames, loading: gamesLoading } = useGames();
  const { userId, profile, isAdmin } = useAuth();
  const [editing, setEditing] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  // The shared catalogue has fresh review stats but no descriptions, so the page
  // shows the cached game at once and loads its own full row for the description.
  const cached = bySlug(slug);
  const fetched = useAsync(() => fetchGameBySlug(slug), [slug]);
  const game = useMemo(
    () => (cached ? { ...cached, description: fetched.data?.description ?? '' } : fetched.data),
    [cached, fetched.data]
  );

  const reviews = useAsync(() => (game ? fetchReviews(game.id) : Promise.resolve([])), [game?.id]);
  const squadmates = useAsync(() => (userId ? fetchSquadmateIds() : Promise.resolve(new Set<string>())), [userId]);

  const myReview = reviews.data?.find((r) => r.user_id && r.user_id === userId) ?? null;
  const ordered = useMemo(() => {
    const list = reviews.data ?? [];
    const rank = (r: Review) => (r.user_id === userId ? 0 : r.user_id && squadmates.data?.has(r.user_id) ? 1 : 2);
    return [...list].sort((a, b) => rank(a) - rank(b));
  }, [reviews.data, userId, squadmates.data]);

  if (!game && (fetched.loading || gamesLoading)) return <Spinner label="Loading game" />;
  if (!game) return <NotFoundPage what="game" />;

  const scores = categoryScores(game);
  const community = displayScore(game);
  const taste = profile ? tasteOf(profile) : null;
  const personal = scores && taste ? personalScore(scores, taste) : null;
  const reasons = scores && taste ? matchReasons(scores, taste) : [];
  const description = realDescription(game.description);

  const series: RadarSeries[] = [];
  if (scores) series.push({ label: game.review_count ? 'Community scores' : 'Estimated scores', scores, colour: '#c8f65c' });
  if (taste) series.push({ label: 'What you care about', scores: taste, colour: '#ff6f9c', dashed: true });

  async function afterChange() {
    setEditing(false);
    await Promise.all([reviews.reload(), refreshGames()]);
  }

  async function remove(review: Review) {
    if (!window.confirm('Delete this review? This cannot be undone.')) return;
    setActionError(null);
    try {
      await deleteReview(review.id);
      await afterChange();
    } catch (e) {
      setActionError(friendlyError(e));
    }
  }

  return (
    <article className="animate-fade-up">
      <Link to="/" className="mb-4 inline-flex items-center gap-2 text-sm text-mist-400 hover:text-mist-100">
        <ArrowLeft className="h-4 w-4" aria-hidden /> All games
      </Link>

      <div className="relative overflow-hidden rounded-3xl border border-ink-700/70">
        <GameCover src={game.image_url} title={game.title} large eager className="h-64 w-full sm:h-96" />
        <div className="absolute inset-0 bg-gradient-to-t from-ink-950 via-ink-950/60 to-transparent" />
        <div className="absolute inset-x-0 bottom-0 flex flex-col gap-4 p-6 sm:flex-row sm:items-end sm:justify-between sm:p-8">
          <div>
            <p className="eyebrow mb-2">{game.genre}</p>
            <h1 className="text-3xl font-bold text-mist-50 sm:text-5xl">{game.title}</h1>
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <CommunityScore value={community?.value ?? null} estimated={community?.estimated} count={game.review_count} size="lg" />
              <span className="text-sm text-mist-300">
                {game.review_count} review{game.review_count === 1 ? '' : 's'}
              </span>
            </div>
          </div>
          {personal != null && <MatchRing score={personal} size={88} />}
        </div>
      </div>

      <div className="mt-8 grid gap-8 lg:grid-cols-3">
        <div className="space-y-8 lg:col-span-2">
          <section className="surface p-6">
            <dl className="grid gap-4 text-sm sm:grid-cols-3">
              <div className="flex items-center gap-2 text-mist-400">
                <Users className="h-4 w-4" aria-hidden />
                <dt className="sr-only">Developer</dt>
                <dd className="text-mist-100">{game.developer}</dd>
              </div>
              <div className="flex items-center gap-2 text-mist-400">
                <Layers className="h-4 w-4" aria-hidden />
                <dt className="sr-only">Publisher</dt>
                <dd className="text-mist-100">{game.publisher}</dd>
              </div>
              {game.release_date && (
                <div className="flex items-center gap-2 text-mist-400">
                  <Calendar className="h-4 w-4" aria-hidden />
                  <dt className="sr-only">Released</dt>
                  <dd className="text-mist-100">{formatDate(game.release_date)}</dd>
                </div>
              )}
            </dl>
            {game.platform.length > 0 && (
              <ul className="mt-5 flex flex-wrap gap-2" aria-label="Platforms">
                {game.platform.map((p) => (
                  <li key={p} className={`chip ${profile?.platforms.includes(p) ? 'border-lime-400/50 text-lime-300' : ''}`}>
                    {p}
                  </li>
                ))}
              </ul>
            )}
            {description && <p className="mt-5 line-clamp-[12] whitespace-pre-line leading-relaxed text-mist-300">{description}</p>}
          </section>

          <section aria-labelledby="reviews-heading" className="surface p-6">
            <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
              <h2 id="reviews-heading" className="text-2xl font-bold text-mist-50">Reviews</h2>
              {userId ? (
                !myReview && !editing && <Button onClick={() => setEditing(true)}>Write a review</Button>
              ) : (
                <ButtonLink to={`/signin?next=/games/${game.slug}`}>Sign in to review</ButtonLink>
              )}
            </div>

            {actionError && <div className="mb-4"><Notice>{actionError}</Notice></div>}

            {editing && userId && (
              <div className="mb-8 rounded-2xl border border-ink-700 p-5">
                <ReviewForm
                  gameId={game.id}
                  userId={userId}
                  existing={myReview}
                  onSaved={afterChange}
                  onCancel={() => setEditing(false)}
                />
              </div>
            )}

            {reviews.loading && !reviews.data ? (
              <Spinner label="Loading reviews" />
            ) : reviews.error ? (
              <Notice>{reviews.error}</Notice>
            ) : ordered.length === 0 ? (
              <EmptyState icon={<Pencil className="h-6 w-6" />} title="No reviews yet">
                Be the first. Your squad&apos;s picks get better with every rating.
              </EmptyState>
            ) : (
              <ul className="space-y-4">
                {ordered.map((review) =>
                  editing && review.id === myReview?.id ? null : (
                    <ReviewItem
                      key={review.id}
                      review={review}
                      mine={review.user_id === userId}
                      squadmate={Boolean(review.user_id && squadmates.data?.has(review.user_id))}
                      canModerate={isAdmin}
                      onEdit={() => setEditing(true)}
                      onDelete={() => remove(review)}
                    />
                  )
                )}
              </ul>
            )}
          </section>
        </div>

        <aside className="space-y-6">
          <section className="surface p-6 lg:sticky lg:top-24">
            <h2 className="mb-1 text-center text-lg font-semibold text-mist-50">Score breakdown</h2>
            {scores ? (
              <>
                <RadarChart title={`${game.title} score breakdown`} series={series} size={300} />
                <RadarLegend series={series} />
              </>
            ) : (
              <p className="py-8 text-center text-sm text-mist-400">No scores yet.</p>
            )}

            {taste && reasons.length > 0 && (
              <ul className="mt-6 space-y-2 border-t border-ink-700 pt-5 text-sm">
                {reasons.map((r) => (
                  <li key={r.category} className="flex items-start gap-2">
                    <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${r.kind === 'strength' ? 'bg-lime-400' : 'bg-rose-400'}`} aria-hidden />
                    <span className="text-mist-300">
                      <strong className="text-mist-50">{CATEGORY_LABELS[r.category]}</strong>{' '}
                      {r.kind === 'strength' ? 'is a strength' : 'is weak'} ({r.score.toFixed(1)}), and it matters to you
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {!userId && (
              <p className="mt-6 border-t border-ink-700 pt-5 text-sm text-mist-400">
                <Link to="/signup" className="font-semibold text-lime-400 underline">Create an account</Link> to see how well this fits your taste.
              </p>
            )}

            <ButtonLink to={`/versus/${game.slug}`} variant="secondary" className="mt-6 w-full">
              <Swords className="h-4 w-4" aria-hidden /> Compare with another game
            </ButtonLink>
          </section>
        </aside>
      </div>
    </article>
  );
}
