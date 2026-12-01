import { Link, useParams } from 'react-router-dom';
import { Monitor, Pencil } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useAsync } from '../hooks/useAsync';
import { fetchProfileByUsername, fetchReviewsByUsers } from '../lib/api';
import { formatDate } from '../lib/format';
import { tasteSimilarity } from '../lib/scoring';
import { tasteOf } from '../types';
import { GameCover } from '../components/GameCover';
import { RadarChart, RadarLegend, type RadarSeries } from '../components/RadarChart';
import { Avatar, ButtonLink, EmptyState, Spinner } from '../components/ui';
import NotFoundPage from './NotFoundPage';

export default function ProfilePage() {
  const { username = '' } = useParams();
  const { profile: me } = useAuth();
  const profile = useAsync(() => fetchProfileByUsername(username), [username]);
  const reviews = useAsync(
    () => (profile.data ? fetchReviewsByUsers([profile.data.id], 100) : Promise.resolve([])),
    [profile.data?.id]
  );

  if (profile.loading) return <Spinner label="Loading profile" />;
  if (!profile.data) return <NotFoundPage what="player" />;

  const p = profile.data;
  const isMe = me?.id === p.id;
  const similarity = me && !isMe ? tasteSimilarity(tasteOf(me), tasteOf(p)) : null;
  const series: RadarSeries[] = [{ label: p.username, scores: tasteOf(p), colour: '#ff6f9c' }];
  if (me && !isMe) series.push({ label: 'You', scores: tasteOf(me), colour: '#c8f65c', dashed: true });

  return (
    <div className="grid gap-8 lg:grid-cols-[320px_1fr]">
      <aside className="space-y-4">
        <div className="surface p-6 text-center">
          <div className="flex justify-center"><Avatar name={p.username} size="lg" /></div>
          <h1 className="mt-3 text-2xl font-bold text-mist-50">{p.username}</h1>
          <p className="text-sm text-mist-500">
            Joined {formatDate(p.created_at, { month: 'long', year: 'numeric' })}
          </p>
          {similarity != null && (
            <p className="mt-4 rounded-xl bg-ink-800 px-3 py-2 text-sm text-mist-300">
              <span className="font-display text-2xl font-bold text-lime-400">{similarity}%</span> taste overlap with you
            </p>
          )}
          <RadarChart title={`${p.username}'s taste`} series={series} size={260} showValues={!series[1]} />
          <RadarLegend series={series} />
          {p.platforms.length > 0 && (
            <ul className="mt-4 flex flex-wrap items-center justify-center gap-1.5" aria-label="Platforms">
              <li aria-hidden><Monitor className="h-4 w-4 text-mist-500" /></li>
              {p.platforms.map((x) => <li key={x} className="chip">{x}</li>)}
            </ul>
          )}
          {isMe && (
            <ButtonLink to="/me" variant="secondary" size="sm" className="mt-5 w-full">
              <Pencil className="h-3.5 w-3.5" aria-hidden /> Edit taste
            </ButtonLink>
          )}
        </div>
      </aside>

      <section aria-labelledby="profile-reviews">
        <h2 id="profile-reviews" className="mb-4 text-xl font-bold text-mist-50">
          Reviews {reviews.data && <span className="text-mist-500">({reviews.data.length})</span>}
        </h2>
        {reviews.loading ? (
          <Spinner label="Loading reviews" />
        ) : !reviews.data?.length ? (
          <EmptyState icon={<Pencil className="h-6 w-6" />} title="No reviews yet" />
        ) : (
          <ul className="space-y-3">
            {reviews.data.map((r) => (
              <li key={r.id} className="surface flex gap-4 p-4">
                {r.game && <GameCover src={r.game.image_url} title={r.game.title} className="aspect-video w-28 shrink-0 rounded-lg" />}
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      {r.game && (
                        <Link to={`/games/${r.game.slug}`} className="font-display font-semibold text-mist-50 hover:text-lime-400">
                          {r.game.title}
                        </Link>
                      )}
                      <p className="text-sm text-mist-300">{r.title}</p>
                    </div>
                    <span className="rounded-lg bg-ink-800 px-2.5 py-1 font-display text-lg font-bold text-lime-400">{r.rating}</span>
                  </div>
                  {r.content && <p className="mt-2 line-clamp-2 text-sm text-mist-400">{r.content}</p>}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
