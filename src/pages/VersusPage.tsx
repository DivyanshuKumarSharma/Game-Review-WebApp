import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeftRight, Crown, Swords, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useGames } from '../context/GamesContext';
import { categoryScores, compareScores, displayScore, personalScore } from '../lib/scoring';
import { CATEGORY_LABELS, tasteOf, type GameWithStats } from '../types';
import { GameCover } from '../components/GameCover';
import { GamePicker } from '../components/GamePicker';
import { RadarChart, RadarLegend } from '../components/RadarChart';
import { CommunityScore, MatchRing } from '../components/Scores';
import { Button, Notice, PageHeader, Spinner } from '../components/ui';

const COLOURS = { a: '#c8f65c', b: '#6cb6ff' };

function Slot({
  side,
  game,
  games,
  exclude,
  onPick,
  onClear,
}: {
  side: 'a' | 'b';
  game?: GameWithStats;
  games: GameWithStats[];
  exclude: string[];
  onPick: (g: GameWithStats) => void;
  onClear: () => void;
}) {
  if (!game) {
    return (
      <div className="surface flex min-h-48 flex-col justify-center gap-3 border-dashed p-6">
        <p className="text-sm font-medium text-mist-400">{side === 'a' ? 'First game' : 'Second game'}</p>
        <GamePicker games={games} exclude={exclude} onPick={onPick} label={`Choose the ${side === 'a' ? 'first' : 'second'} game`} />
      </div>
    );
  }
  const score = displayScore(game);
  return (
    <div className="surface relative overflow-hidden" style={{ borderColor: `${COLOURS[side]}66` }}>
      <GameCover src={game.image_url} title={game.title} eager className="aspect-video w-full" />
      <div className="absolute inset-0 bg-gradient-to-t from-ink-950 via-ink-950/40 to-transparent" />
      <button
        onClick={onClear}
        className="absolute right-3 top-3 rounded-lg bg-ink-950/80 p-1.5 text-mist-300 hover:text-mist-50"
        aria-label={`Change ${game.title}`}
      >
        <X className="h-4 w-4" />
      </button>
      <div className="absolute inset-x-0 bottom-0 p-5">
        <span className="mb-2 inline-block h-1.5 w-10 rounded-full" style={{ background: COLOURS[side] }} aria-hidden />
        <h2 className="font-display text-2xl font-bold text-mist-50">
          <Link to={`/games/${game.slug}`} className="hover:underline">{game.title}</Link>
        </h2>
        <div className="mt-2 flex items-center gap-3 text-sm text-mist-300">
          <CommunityScore value={score?.value ?? null} estimated={score?.estimated} count={game.review_count} />
          {game.genre}
        </div>
      </div>
    </div>
  );
}

export default function VersusPage() {
  const { a: slugA, b: slugB } = useParams();
  const navigate = useNavigate();
  const { games, bySlug, loading } = useGames();
  const { profile } = useAuth();

  if (loading) return <Spinner label="Loading games" />;

  const a = slugA ? bySlug(slugA) : undefined;
  const b = slugB ? bySlug(slugB) : undefined;
  const go = (nextA?: string, nextB?: string) =>
    navigate(['/versus', nextA, nextA && nextB].filter(Boolean).join('/'), { replace: true });

  const scoresA = a && categoryScores(a);
  const scoresB = b && categoryScores(b);
  const taste = profile ? tasteOf(profile) : null;
  const duels = scoresA && scoresB ? compareScores(scoresA, scoresB) : [];
  const winsA = duels.filter((d) => d.winner === 'a').length;
  const winsB = duels.filter((d) => d.winner === 'b').length;
  const youA = scoresA && taste ? personalScore(scoresA, taste) : null;
  const youB = scoresB && taste ? personalScore(scoresB, taste) : null;

  return (
    <>
      <PageHeader eyebrow="Versus" title="Which one should I play?">
        Pick two games to compare them category by category, and see which one fits your taste. Share the URL to settle
        an argument.
      </PageHeader>

      {(slugA && !a) || (slugB && !b) ? (
        <div className="mb-6"><Notice>One of those games isn&apos;t in the catalogue. Pick another below.</Notice></div>
      ) : null}

      <div className="grid items-center gap-4 md:grid-cols-[1fr_auto_1fr]">
        <Slot side="a" game={a} games={games} exclude={b ? [b.id] : []} onPick={(g) => go(g.slug, b?.slug)} onClear={() => go(b?.slug)} />
        <div className="flex justify-center">
          {a && b ? (
            <Button variant="secondary" onClick={() => go(b.slug, a.slug)} aria-label="Swap games">
              <ArrowLeftRight className="h-4 w-4" aria-hidden />
            </Button>
          ) : (
            <span className="rounded-full bg-ink-800 p-3 text-lime-400"><Swords className="h-5 w-5" aria-hidden /></span>
          )}
        </div>
        <Slot side="b" game={b} games={games} exclude={a ? [a.id] : []} onPick={(g) => go(a?.slug ?? g.slug, a ? g.slug : undefined)} onClear={() => go(a?.slug)} />
      </div>

      {a && b && scoresA && scoresB && (
        <div className="mt-10 grid gap-8 lg:grid-cols-2">
          <section className="surface p-6" aria-labelledby="overlay-heading">
            <h2 id="overlay-heading" className="mb-2 text-center text-lg font-semibold text-mist-50">Side by side</h2>
            <RadarChart
              title={`${a.title} versus ${b.title}`}
              size={320}
              showValues={false}
              series={[
                { label: a.title, scores: scoresA, colour: COLOURS.a },
                { label: b.title, scores: scoresB, colour: COLOURS.b },
              ]}
            />
            <RadarLegend
              series={[
                { label: a.title, scores: scoresA, colour: COLOURS.a },
                { label: b.title, scores: scoresB, colour: COLOURS.b },
              ]}
            />
          </section>

          <section className="space-y-6">
            <div className="surface overflow-hidden">
              <table className="w-full text-sm">
                <caption className="sr-only">Category scores compared</caption>
                <thead className="border-b border-ink-700 text-xs uppercase tracking-wider text-mist-500">
                  <tr>
                    <th scope="col" className="px-5 py-3 text-left">Category</th>
                    <th scope="col" className="px-5 py-3 text-right" style={{ color: COLOURS.a }}>{a.title}</th>
                    <th scope="col" className="px-5 py-3 text-right" style={{ color: COLOURS.b }}>{b.title}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-ink-800">
                  {duels.map((d) => (
                    <tr key={d.category}>
                      <th scope="row" className="px-5 py-3 text-left font-medium text-mist-300">{CATEGORY_LABELS[d.category]}</th>
                      {(['a', 'b'] as const).map((side) => (
                        <td key={side} className={`px-5 py-3 text-right font-display text-lg ${d.winner === side ? 'font-bold text-mist-50' : 'text-mist-500'}`}>
                          {d.winner === side && <Crown className="mr-1.5 inline h-3.5 w-3.5 text-amber-400" aria-label="wins" />}
                          {d[side].toFixed(1)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="border-t border-ink-700 px-5 py-3 text-sm text-mist-400">
                {winsA === winsB
                  ? `Dead even: ${winsA} categories each.`
                  : `${winsA > winsB ? a.title : b.title} wins ${Math.max(winsA, winsB)} of 5 categories.`}
              </p>
            </div>

            {youA != null && youB != null ? (
              <div className="surface flex items-center gap-5 p-6">
                <div className="flex gap-3">
                  <MatchRing score={youA} size={64} label="A" />
                  <MatchRing score={youB} size={64} label="B" />
                </div>
                <div>
                  <p className="eyebrow">Your verdict</p>
                  <p className="mt-1 font-display text-xl font-bold text-mist-50">
                    {Math.abs(youA - youB) < 0.3 ? 'Toss-up. Both fit you about equally.' : `Play ${youA > youB ? a.title : b.title}.`}
                  </p>
                  <p className="text-sm text-mist-400">Based on what you care about, from your taste profile.</p>
                </div>
              </div>
            ) : (
              <Notice tone="info">
                <Link to="/signup" className="font-semibold underline">Sign up</Link> to get a verdict based on your own taste.
              </Notice>
            )}
          </section>
        </div>
      )}
    </>
  );
}
