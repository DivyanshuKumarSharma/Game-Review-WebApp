import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle, Check, Copy, Crown, Dices, LogOut, RefreshCw, Settings, Share2, ThumbsUp, Trash2, UserMinus, Vote,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useGames } from '../context/GamesContext';
import { useAsync } from '../hooks/useAsync';
import {
  castVote, clearVotes, deleteSquad, fetchReviewsByUsers, fetchSquad, fetchVotes, regenerateInvite, removeMember,
  renameSquad, subscribeToVotes, withdrawVote,
} from '../lib/api';
import { friendlyError } from '../lib/errors';
import { inviteLink } from '../lib/invite';
import { pickWeighted, rankForGroup, spinPool, type GroupPick, type GroupStrategy, type SquadMemberTaste } from '../lib/scoring';
import { squadNameSchema } from '../lib/validation';
import { tasteOf, type Squad, type SquadMember, type SquadVote } from '../types';
import { GameCover } from '../components/GameCover';
import { RadarChart } from '../components/RadarChart';
import { Avatar, Button, EmptyState, Notice, PageHeader, Spinner } from '../components/ui';
import NotFoundPage from './NotFoundPage';

const scoreTone = (s: number) => (s >= 8 ? 'text-lime-400' : s >= 6.5 ? 'text-amber-300' : 'text-rose-300');

function InvitePanel({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  const link = inviteLink(code);
  const canShare = typeof navigator !== 'undefined' && 'share' in navigator;

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked: the link is selectable in the field.
    }
  }

  return (
    <div className="surface mb-8 flex flex-col gap-3 p-5 sm:flex-row sm:items-center">
      <div className="flex-1">
        <p className="font-semibold text-mist-50">Invite your friends</p>
        <p className="text-sm text-mist-400">Anyone with this link can join. Drop it in your group chat.</p>
      </div>
      <label htmlFor="invite-link" className="sr-only">Invite link</label>
      <input id="invite-link" readOnly value={link} className="input sm:w-80" onFocus={(e) => e.currentTarget.select()} />
      <div className="flex gap-2">
        <Button onClick={copy} variant={copied ? 'secondary' : 'primary'}>
          {copied ? <Check className="h-4 w-4" aria-hidden /> : <Copy className="h-4 w-4" aria-hidden />}
          {copied ? 'Copied' : 'Copy'}
        </Button>
        {canShare && (
          <Button variant="secondary" aria-label="Share invite link" onClick={() => navigator.share({ title: 'Join my squad on PlaySuggest', url: link }).catch(() => {})}>
            <Share2 className="h-4 w-4" aria-hidden />
          </Button>
        )}
      </div>
    </div>
  );
}

function PickRow({
  pick,
  rank,
  votes,
  voters,
  votedByMe,
  onVote,
  busy,
}: {
  pick: GroupPick;
  rank: number;
  votes: number;
  voters: string[];
  votedByMe: boolean;
  onVote: () => void;
  busy: boolean;
}) {
  const { game, fits, lowest, score } = pick;
  return (
    <li className="surface flex flex-col gap-4 p-4 sm:flex-row sm:items-center">
      <div className="flex items-center gap-4 sm:w-64 sm:shrink-0">
        <span className="w-6 text-center font-display text-lg font-bold text-ink-500">{rank}</span>
        <GameCover src={game.image_url} title={game.title} className="aspect-video w-28 shrink-0 rounded-lg" />
        <div className="min-w-0">
          <Link to={`/games/${game.slug}`} className="line-clamp-2 font-display font-semibold text-mist-50 hover:text-lime-400">
            {game.title}
          </Link>
          <p className="text-xs text-mist-500">{game.genre}</p>
        </div>
      </div>

      <div className="flex-1">
        <ul className="flex flex-wrap gap-2" aria-label="How it fits each member">
          {fits.map((f) => (
            <li
              key={f.userId}
              className="flex items-center gap-1.5 rounded-full border border-ink-700 bg-ink-950/50 py-0.5 pl-0.5 pr-2.5 text-xs"
              title={f.source === 'review' ? `${f.username} rated it ${f.score}` : `Predicted for ${f.username}`}
            >
              <Avatar name={f.username} size="sm" />
              <span className="text-mist-400">{f.username}</span>
              <span className={`font-bold ${scoreTone(f.score)}`}>{f.score.toFixed(1)}</span>
              {f.source === 'review' && <Check className="h-3 w-3 text-sky-300" aria-label="has played it" />}
            </li>
          ))}
        </ul>
        {lowest.score < 6 && fits.length > 1 && (
          <p className="mt-2 flex items-center gap-1.5 text-xs text-amber-300">
            <AlertTriangle className="h-3.5 w-3.5" aria-hidden /> {lowest.username} might not enjoy it
          </p>
        )}
      </div>

      <div className="flex items-center justify-between gap-4 sm:flex-col sm:items-end">
        <div className="text-right">
          <p className={`font-display text-3xl font-bold leading-none ${scoreTone(score)}`}>{score.toFixed(1)}</p>
          <p className="text-[10px] uppercase tracking-wider text-mist-500">group fit</p>
        </div>
        <Button
          size="sm"
          variant={votedByMe ? 'primary' : 'secondary'}
          onClick={onVote}
          disabled={busy}
          aria-pressed={votedByMe}
          title={voters.length ? `Votes: ${voters.join(', ')}` : 'Vote for this one'}
        >
          <ThumbsUp className="h-3.5 w-3.5" aria-hidden />
          {votes > 0 ? votes : 'Vote'}
        </Button>
      </div>
    </li>
  );
}

function SpinPanel({ pool, resetKey }: { pool: GroupPick[]; resetKey: string }) {
  const [spinning, setSpinning] = useState(false);
  const [showing, setShowing] = useState<GroupPick | null>(null);
  const [result, setResult] = useState<GroupPick | null>(null);
  const timer = useRef<ReturnType<typeof setInterval>>();

  useEffect(() => () => clearInterval(timer.current), []);
  useEffect(() => {
    setResult(null);
  }, [resetKey]);

  function spin() {
    if (pool.length === 0) return;
    const winner = pickWeighted(pool)!;
    setResult(null);
    setSpinning(true);
    let ticks = 0;
    clearInterval(timer.current);
    timer.current = setInterval(() => {
      ticks += 1;
      setShowing(pool[ticks % pool.length]);
      if (ticks > 16) {
        clearInterval(timer.current);
        setShowing(winner);
        setResult(winner);
        setSpinning(false);
      }
    }, 90);
  }

  const current = spinning ? showing : result;

  return (
    <section className="surface relative mb-8 overflow-hidden p-6" aria-labelledby="spin-heading">
      <div aria-hidden className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full bg-lime-400/10 blur-3xl" />
      <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
        <div className="flex-1">
          <h2 id="spin-heading" className="flex items-center gap-2 text-xl font-bold text-mist-50">
            <Dices className="h-5 w-5 text-lime-400" aria-hidden /> Can&apos;t decide?
          </h2>
          <p className="text-sm text-mist-400">
            {pool.length === 0
              ? 'Nothing to spin for yet.'
              : `Draws from ${pool.length} game${pool.length === 1 ? '' : 's'}, favouring better fits. Once anyone votes, only voted games are in the draw.`}
          </p>
        </div>
        <Button size="lg" onClick={spin} busy={spinning} disabled={pool.length === 0}>
          <Dices className="h-5 w-5" aria-hidden /> {result ? 'Spin again' : 'Spin for us'}
        </Button>
      </div>
      <div aria-live="polite" className="min-h-0">
        {current && (
          <div key={result ? 'done' : 'spin'} className={`mt-5 flex items-center gap-4 rounded-2xl border p-3 ${result ? 'animate-pop border-lime-400/60 bg-lime-400/10' : 'border-ink-700'}`}>
            <GameCover src={current.game.image_url} title={current.game.title} className="aspect-video w-32 rounded-lg" />
            <div>
              {result && <p className="eyebrow">Tonight you&apos;re playing</p>}
              <p className="font-display text-xl font-bold text-mist-50">{current.game.title}</p>
              {result && (
                <Link to={`/games/${result.game.slug}`} className="text-sm text-lime-400 underline">See the game</Link>
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

function OwnerSettings({
  squad,
  members,
  me,
  onChanged,
}: {
  squad: Squad;
  members: SquadMember[];
  me: string;
  onChanged: () => Promise<void>;
}) {
  const navigate = useNavigate();
  const [name, setName] = useState(squad.name);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function act(key: string, fn: () => Promise<unknown>) {
    setBusy(key);
    setError(null);
    try {
      await fn();
      await onChanged();
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <details className="surface mb-8 p-5">
      <summary className="flex cursor-pointer items-center gap-2 font-semibold text-mist-100">
        <Settings className="h-4 w-4" aria-hidden /> Squad settings
      </summary>
      <div className="mt-5 grid gap-6 md:grid-cols-2">
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            const parsed = squadNameSchema.safeParse(name);
            if (!parsed.success) return setError(parsed.error.issues[0].message);
            void act('rename', () => renameSquad(squad.id, parsed.data));
          }}
        >
          <label htmlFor="rename" className="text-sm text-mist-400">Name</label>
          <div className="flex gap-2">
            <input id="rename" className="input" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} />
            <Button type="submit" variant="secondary" busy={busy === 'rename'}>Save</Button>
          </div>
        </form>
        <div className="space-y-2">
          <p className="text-sm text-mist-400">Invite link leaked? Make a new one; the old link stops working.</p>
          <Button variant="secondary" busy={busy === 'invite'} onClick={() => act('invite', () => regenerateInvite(squad.id))}>
            <RefreshCw className="h-4 w-4" aria-hidden /> New invite link
          </Button>
        </div>
        <div className="md:col-span-2">
          <p className="mb-2 text-sm text-mist-400">Members</p>
          <ul className="divide-y divide-ink-800 rounded-xl border border-ink-700">
            {members.map((m) => (
              <li key={m.user_id} className="flex items-center gap-3 px-4 py-2">
                <Avatar name={m.profile.username} size="sm" />
                <span className="flex-1 text-sm">{m.profile.username}</span>
                {m.user_id === me ? (
                  <span className="chip"><Crown className="h-3 w-3" aria-hidden /> Owner</span>
                ) : (
                  <Button
                    size="sm"
                    variant="ghost"
                    busy={busy === m.user_id}
                    onClick={() =>
                      window.confirm(`Remove ${m.profile.username} from the squad?`) &&
                      act(m.user_id, () => removeMember(squad.id, m.user_id))
                    }
                  >
                    <UserMinus className="h-4 w-4" aria-hidden /> Remove
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </div>
      </div>
      {error && <div className="mt-4"><Notice>{error}</Notice></div>}
      <div className="mt-6 border-t border-ink-700 pt-5">
        <Button
          variant="danger"
          busy={busy === 'delete'}
          onClick={async () => {
            if (!window.confirm(`Delete ${squad.name} for everyone? Votes and membership are removed. This cannot be undone.`)) return;
            setBusy('delete');
            try {
              await deleteSquad(squad.id);
              navigate('/squads', { replace: true });
            } catch (e) {
              setError(friendlyError(e));
              setBusy(null);
            }
          }}
        >
          <Trash2 className="h-4 w-4" aria-hidden /> Delete squad
        </Button>
      </div>
    </details>
  );
}

export default function SquadPage() {
  const { id = '' } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { userId, profile } = useAuth();
  const { games, loading: gamesLoading } = useGames();

  const squad = useAsync(() => fetchSquad(id), [id]);
  const memberIds = useMemo(() => squad.data?.members.map((m) => m.user_id) ?? [], [squad.data]);
  const reviews = useAsync(() => fetchReviewsByUsers(memberIds, 1000), [memberIds.join(',')]);

  const [votes, setVotes] = useState<SquadVote[]>([]);
  const [voting, setVoting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [strategy, setStrategy] = useState<GroupStrategy>('average');
  const [sharedOnly, setSharedOnly] = useState(true);
  const [hidePlayed, setHidePlayed] = useState(false);
  const [showInvite, setShowInvite] = useState(params.get('new') === '1');
  const notify = useRef<() => void>(() => {});

  const loadVotes = useCallback(async () => {
    try {
      setVotes(await fetchVotes(id));
    } catch (e) {
      setError(friendlyError(e));
    }
  }, [id]);

  useEffect(() => {
    void loadVotes();
    const live = subscribeToVotes(id, () => void loadVotes());
    notify.current = live.notify;
    // Fallback in case the realtime connection drops.
    const poll = setInterval(() => document.visibilityState === 'visible' && void loadVotes(), 30_000);
    return () => {
      live.unsubscribe();
      clearInterval(poll);
    };
  }, [id, loadVotes]);

  const members: SquadMemberTaste[] = useMemo(
    () =>
      (squad.data?.members ?? []).map((m) => ({
        userId: m.user_id,
        username: m.profile.username,
        taste: tasteOf(m.profile),
        platforms: m.profile.platforms,
      })),
    [squad.data]
  );

  const ratings = useMemo(() => {
    const map = new Map<string, Map<string, number>>();
    for (const r of reviews.data ?? []) {
      if (!r.user_id) continue;
      if (!map.has(r.game_id)) map.set(r.game_id, new Map());
      map.get(r.game_id)!.set(r.user_id, r.rating);
    }
    return map;
  }, [reviews.data]);

  const anyPlatforms = members.some((m) => m.platforms.length > 0);
  const picks = useMemo(
    () => rankForGroup(games, members, { strategy, sharedPlatformsOnly: sharedOnly && anyPlatforms, hidePlayed, ratings }),
    [games, members, strategy, sharedOnly, anyPlatforms, hidePlayed, ratings]
  );
  const allPicks = useMemo(
    () => rankForGroup(games, members, { strategy, sharedPlatformsOnly: false, hidePlayed: false, ratings }),
    [games, members, strategy, ratings]
  );

  const usernames = useMemo(() => new Map(members.map((m) => [m.userId, m.username])), [members]);
  const voteCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const v of votes) counts.set(v.game_id, (counts.get(v.game_id) ?? 0) + 1);
    return counts;
  }, [votes]);
  const votersFor = (gameId: string) => votes.filter((v) => v.game_id === gameId).map((v) => usernames.get(v.user_id) ?? '?');
  const myVotes = new Set(votes.filter((v) => v.user_id === userId).map((v) => v.game_id));
  const shortlist = allPicks
    .filter((p) => voteCounts.has(p.game.id))
    .sort((a, b) => (voteCounts.get(b.game.id) ?? 0) - (voteCounts.get(a.game.id) ?? 0) || b.score - a.score);
  const pool = spinPool(voteCounts.size ? allPicks : picks, voteCounts);

  async function toggleVote(gameId: string) {
    if (!userId) return;
    setVoting(true);
    setError(null);
    try {
      if (myVotes.has(gameId)) await withdrawVote(id, gameId, userId);
      else await castVote(id, gameId);
      await loadVotes();
      notify.current();
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setVoting(false);
    }
  }

  if (squad.loading || gamesLoading) return <Spinner label="Loading squad" />;
  if (squad.error) return <Notice>{squad.error}</Notice>;
  if (!squad.data) return <NotFoundPage what="squad" />;

  const { squad: info, members: rawMembers } = squad.data;
  const isOwner = info.owner_id === userId;
  const mePlatformsMissing = profile && profile.platforms.length === 0;
  const recent = (reviews.data ?? []).slice(0, 8);

  return (
    <>
      <PageHeader
        eyebrow="Squad"
        title={info.name}
        actions={
          <>
            <Button variant="secondary" onClick={() => setShowInvite((s) => !s)}>
              <Share2 className="h-4 w-4" aria-hidden /> Invite
            </Button>
            {!isOwner && (
              <Button
                variant="ghost"
                onClick={async () => {
                  if (!window.confirm(`Leave ${info.name}?`)) return;
                  try {
                    await removeMember(id, userId!);
                    navigate('/squads', { replace: true });
                  } catch (e) {
                    setError(friendlyError(e));
                  }
                }}
              >
                <LogOut className="h-4 w-4" aria-hidden /> Leave
              </Button>
            )}
          </>
        }
      >
        {members.length} member{members.length === 1 ? '' : 's'}. Picks combine everyone&apos;s taste; if someone has already
        played a game, their real rating is used instead of a prediction.
      </PageHeader>

      {showInvite && <InvitePanel code={info.invite_code} />}
      {isOwner && <OwnerSettings squad={info} members={rawMembers} me={userId!} onChanged={squad.reload} />}
      {error && <div className="mb-6"><Notice>{error}</Notice></div>}
      {mePlatformsMissing && (
        <div className="mb-6">
          <Notice tone="info">
            Add the platforms you own in <Link to="/me" className="font-semibold underline">Taste &amp; settings</Link> so picks only include games you can all play.
          </Notice>
        </div>
      )}

      <div className="grid gap-8 lg:grid-cols-[1fr_320px]">
        <div>
          <SpinPanel pool={pool} resetKey={`${strategy}-${sharedOnly}-${hidePlayed}`} />

          <section aria-labelledby="picks-heading">
            <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <h2 id="picks-heading" className="text-xl font-bold text-mist-50">Best picks for the squad</h2>
              <div role="radiogroup" aria-label="How to combine scores" className="inline-flex rounded-xl border border-ink-700 bg-ink-900 p-1 text-sm">
                {([
                  ['average', 'Best on average'],
                  ['least-misery', 'Nobody hates it'],
                ] as const).map(([value, label]) => (
                  <button
                    key={value}
                    role="radio"
                    aria-checked={strategy === value}
                    onClick={() => setStrategy(value)}
                    className={`rounded-lg px-3 py-1.5 font-medium ${strategy === value ? 'bg-lime-400 text-ink-950' : 'text-mist-400 hover:text-mist-100'}`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <div className="mb-5 flex flex-wrap gap-x-6 gap-y-2 text-sm text-mist-300">
              <label className="flex items-center gap-2">
                <input type="checkbox" className="h-4 w-4 accent-lime-400" checked={sharedOnly} disabled={!anyPlatforms} onChange={(e) => setSharedOnly(e.target.checked)} />
                Only games everyone can play{!anyPlatforms && ' (nobody has listed platforms yet)'}
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" className="h-4 w-4 accent-lime-400" checked={hidePlayed} onChange={(e) => setHidePlayed(e.target.checked)} />
                Skip games someone has played
              </label>
            </div>

            {picks.length === 0 ? (
              <EmptyState icon={<Dices className="h-6 w-6" />} title="No games fit those filters">
                Try turning a filter off, or add more games to the catalogue.
              </EmptyState>
            ) : (
              <ol className="space-y-3">
                {picks.slice(0, 15).map((pick, i) => (
                  <PickRow
                    key={pick.game.id}
                    pick={pick}
                    rank={i + 1}
                    votes={voteCounts.get(pick.game.id) ?? 0}
                    voters={votersFor(pick.game.id)}
                    votedByMe={myVotes.has(pick.game.id)}
                    onVote={() => toggleVote(pick.game.id)}
                    busy={voting}
                  />
                ))}
              </ol>
            )}
          </section>
        </div>

        <aside className="space-y-6">
          <section className="surface p-5" aria-labelledby="shortlist-heading">
            <div className="mb-3 flex items-center justify-between">
              <h2 id="shortlist-heading" className="flex items-center gap-2 font-semibold text-mist-50">
                <Vote className="h-4 w-4 text-lime-400" aria-hidden /> Shortlist
              </h2>
              {isOwner && votes.length > 0 && (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={async () => {
                    if (!window.confirm('Clear every vote and start a new round?')) return;
                    try {
                      await clearVotes(id);
                      await loadVotes();
                      notify.current();
                    } catch (e) {
                      setError(friendlyError(e));
                    }
                  }}
                >
                  New round
                </Button>
              )}
            </div>
            {shortlist.length === 0 ? (
              <p className="text-sm text-mist-400">Vote on picks and they show up here, live for everyone.</p>
            ) : (
              <ol className="space-y-2">
                {shortlist.map((p) => (
                  <li key={p.game.id} className="flex items-center gap-3">
                    <span className="w-6 rounded-md bg-lime-400 text-center font-display text-sm font-bold text-ink-950">
                      {voteCounts.get(p.game.id)}
                    </span>
                    <Link to={`/games/${p.game.slug}`} className="flex-1 truncate text-sm text-mist-100 hover:text-lime-400">
                      {p.game.title}
                    </Link>
                    <span className="truncate text-xs text-mist-500">{votersFor(p.game.id).join(', ')}</span>
                  </li>
                ))}
              </ol>
            )}
          </section>

          <section className="surface p-5" aria-labelledby="members-heading">
            <h2 id="members-heading" className="mb-3 font-semibold text-mist-50">Who&apos;s playing</h2>
            <ul className="space-y-3">
              {rawMembers.map((m) => (
                <li key={m.user_id} className="flex items-center gap-3">
                  <RadarChart title={`${m.profile.username}'s taste`} size={56} series={[{ label: m.profile.username, scores: tasteOf(m.profile), colour: '#ff6f9c' }]} />
                  <div className="min-w-0 flex-1">
                    <Link to={`/u/${m.profile.username}`} className="flex items-center gap-1.5 truncate text-sm font-medium text-mist-100 hover:text-lime-400">
                      {m.profile.username}
                      {m.user_id === info.owner_id && <Crown className="h-3.5 w-3.5 text-amber-400" aria-label="owner" />}
                    </Link>
                    <p className="truncate text-xs text-mist-500">
                      {m.profile.platforms.length ? m.profile.platforms.join(', ') : 'No platforms listed'}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          </section>

          {recent.length > 0 && (
            <section className="surface p-5" aria-labelledby="activity-heading">
              <h2 id="activity-heading" className="mb-3 font-semibold text-mist-50">Recent reviews</h2>
              <ul className="space-y-3 text-sm">
                {recent.map((r) => (
                  <li key={r.id} className="flex items-start gap-2">
                    <Avatar name={r.user_name} size="sm" />
                    <p className="text-mist-400">
                      <span className="text-mist-100">{r.user_name}</span> gave{' '}
                      {r.game ? (
                        <Link to={`/games/${r.game.slug}`} className="text-mist-100 hover:text-lime-400">{r.game.title}</Link>
                      ) : (
                        'a game'
                      )}{' '}
                      <span className={`font-bold ${scoreTone(r.rating)}`}>{r.rating}</span>
                    </p>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </aside>
      </div>
    </>
  );
}
