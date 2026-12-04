import { supabase } from './supabase';
import type {
  GameWithStats,
  Profile,
  Review,
  ReviewWithGame,
  Squad,
  SquadMember,
  SquadVote,
} from '../types';
import type { GameInput, ProfileInput, ReviewInput } from './validation';

// Every Supabase query the app makes goes through this file, so the pages stay
// about UI and the E2E tests have one list of endpoints to mock.

function unwrap<T>(result: { data: T | null; error: unknown }): T {
  if (result.error) throw result.error;
  return result.data as T;
}

const NUMERIC_FIELDS = [
  'gameplay_score', 'graphics_score', 'story_score', 'sound_score', 'value_score',
  'avg_rating', 'rating_stddev', 'avg_gameplay', 'avg_graphics', 'avg_story', 'avg_sound', 'avg_value',
] as const;

/** Postgres numeric values can arrive as strings; make sure they're numbers. */
function normaliseGame(row: GameWithStats): GameWithStats {
  const game = { ...row, platform: row.platform ?? [] };
  for (const field of NUMERIC_FIELDS) {
    const value = game[field];
    (game as Record<string, unknown>)[field] = value == null ? null : Number(value);
  }
  return game;
}

// --- Games -------------------------------------------------------------------

// Every column of games_with_stats except description: only the game page
// shows it, and with thousands of games it would be most of the download.
const CATALOGUE_COLUMNS = [
  'id', 'slug', 'title', 'release_date', 'developer', 'publisher', 'image_url', 'genre', 'platform',
  'gameplay_score', 'graphics_score', 'story_score', 'sound_score', 'value_score', 'rawg_id', 'created_at',
  'review_count', 'avg_rating', 'rating_stddev', 'avg_gameplay', 'avg_graphics', 'avg_story', 'avg_sound', 'avg_value',
].join(',');

// Supabase returns at most 1,000 rows per request, so the catalogue loads in pages.
const CATALOGUE_PAGE = 1000;

// Oldest first, so a game added while the pages load lands at the end instead
// of pushing every row down a place (which would repeat a game across pages).
function cataloguePage(from: number, count?: 'exact') {
  return supabase
    .from('games_with_stats')
    .select(CATALOGUE_COLUMNS, { count })
    .order('created_at')
    .order('id')
    .range(from, from + CATALOGUE_PAGE - 1);
}

/** The whole catalogue, without descriptions (description is ''). Use fetchGameBySlug for one full game. */
export async function fetchGames(): Promise<GameWithStats[]> {
  const first = await cataloguePage(0, 'exact');
  if (first.error) throw first.error;
  const pages = [first.data ?? []];
  const starts = [];
  for (let from = CATALOGUE_PAGE; from < (first.count ?? 0); from += CATALOGUE_PAGE) starts.push(from);
  for (const page of await Promise.all(starts.map((from) => cataloguePage(from)))) {
    pages.push(unwrap(page));
  }
  return (pages.flat() as unknown as GameWithStats[])
    .reverse() // newest first
    .map((row) => normaliseGame({ ...row, description: '' }));
}

export async function fetchGameBySlug(slug: string): Promise<GameWithStats | null> {
  const row = unwrap(await supabase.from('games_with_stats').select('*').eq('slug', slug).maybeSingle());
  return row ? normaliseGame(row as GameWithStats) : null;
}

export async function addGame(input: GameInput, userId: string): Promise<string> {
  const row = unwrap<{ slug: string }>(
    await supabase.from('games').insert({ ...input, added_by: userId }).select('slug').single()
  );
  return row.slug;
}

export interface RawgSearchResult {
  rawgId: number;
  title: string;
  released: string | null;
  imageUrl: string;
  platforms: string[];
  alreadyAdded: string | null;
}

/** Searches RAWG through the import-game Edge Function (the RAWG key stays on the server). */
export async function searchRawg(query: string): Promise<RawgSearchResult[]> {
  const { data, error } = await supabase.functions.invoke('import-game', {
    body: { action: 'search', query },
  });
  if (error) throw await edgeFunctionError(error);
  return (data as { results: RawgSearchResult[] }).results;
}

export async function importFromRawg(rawgId: number): Promise<string> {
  const { data, error } = await supabase.functions.invoke('import-game', {
    body: { action: 'import', rawgId },
  });
  if (error) throw await edgeFunctionError(error);
  return (data as { slug: string }).slug;
}

async function edgeFunctionError(error: { context?: Response; message?: string }) {
  try {
    const body = await error.context?.json();
    if (body?.error) return { code: body.code, message: body.error };
  } catch {
    // Not JSON: fall through.
  }
  return { message: 'Adding games is not available right now.' };
}

// --- Reviews -----------------------------------------------------------------

const REVIEW_WITH_AUTHOR = '*, author:profiles(username)';

type ReviewRow = Review & { author: { username: string } | null };

/** Uses the author's current username, so renames show on old reviews too. */
function withCurrentName(row: ReviewRow): Review {
  const { author, ...review } = row;
  return { ...review, user_name: author?.username ?? review.user_name };
}

export async function fetchReviews(gameId: string): Promise<Review[]> {
  const rows = unwrap(
    await supabase
      .from('reviews')
      .select(REVIEW_WITH_AUTHOR)
      .eq('game_id', gameId)
      .order('created_at', { ascending: false })
  );
  return (rows as ReviewRow[]).map(withCurrentName);
}

export async function fetchReviewsByUsers(userIds: string[], limit = 200): Promise<ReviewWithGame[]> {
  if (userIds.length === 0) return [];
  const rows = unwrap(
    await supabase
      .from('reviews')
      .select(`${REVIEW_WITH_AUTHOR}, game:games(id, slug, title, image_url)`)
      .in('user_id', userIds)
      .order('created_at', { ascending: false })
      .limit(limit)
  );
  return (rows as (ReviewRow & Pick<ReviewWithGame, 'game'>)[]).map((row) => ({
    ...withCurrentName(row),
    game: row.game,
  }));
}

export async function createReview(gameId: string, userId: string, input: ReviewInput): Promise<Review> {
  return unwrap(
    await supabase.from('reviews').insert({ ...input, game_id: gameId, user_id: userId }).select('*').single()
  ) as Review;
}

export async function updateReview(reviewId: string, input: ReviewInput): Promise<Review> {
  return unwrap(await supabase.from('reviews').update(input).eq('id', reviewId).select('*').single()) as Review;
}

export async function deleteReview(reviewId: string): Promise<void> {
  unwrap(await supabase.from('reviews').delete().eq('id', reviewId));
}

// --- Profiles ----------------------------------------------------------------

export async function fetchProfile(userId: string): Promise<Profile | null> {
  return unwrap(await supabase.from('profiles').select('*').eq('id', userId).maybeSingle()) as Profile | null;
}

export async function fetchProfileByUsername(username: string): Promise<Profile | null> {
  return unwrap(
    await supabase.from('profiles').select('*').eq('username', username.toLowerCase()).maybeSingle()
  ) as Profile | null;
}

export async function isUsernameTaken(username: string): Promise<boolean> {
  const { count, error } = await supabase
    .from('profiles')
    .select('id', { count: 'exact', head: true })
    .eq('username', username.toLowerCase());
  if (error) throw error;
  return (count ?? 0) > 0;
}

export async function updateProfile(userId: string, input: ProfileInput): Promise<Profile> {
  return unwrap(await supabase.from('profiles').update(input).eq('id', userId).select('*').single()) as Profile;
}

// --- Squads ------------------------------------------------------------------

export async function fetchMySquads(userId: string): Promise<(Squad & { member_count: number })[]> {
  const rows = unwrap(
    await supabase
      .from('squad_members')
      .select('squad:squads(*, members:squad_members(count))')
      .eq('user_id', userId)
      .order('joined_at', { ascending: false })
  ) as unknown as { squad: Squad & { members: { count: number }[] } }[];
  return rows
    .filter((r) => r.squad)
    .map(({ squad }) => {
      const { members, ...rest } = squad;
      return { ...rest, member_count: members?.[0]?.count ?? 0 };
    });
}

/** Everyone who shares a squad with the signed-in user (RLS limits rows to their squads). */
export async function fetchSquadmateIds(): Promise<Set<string>> {
  const rows = unwrap(await supabase.from('squad_members').select('user_id')) as { user_id: string }[];
  return new Set(rows.map((r) => r.user_id));
}

export async function createSquad(name: string): Promise<Squad> {
  return unwrap(await supabase.rpc('create_squad', { squad_name: name })) as Squad;
}

export async function previewSquad(code: string): Promise<{ name: string; member_count: number } | null> {
  const rows = unwrap(await supabase.rpc('squad_preview', { code })) as { name: string; member_count: number }[];
  return rows[0] ?? null;
}

export async function joinSquad(code: string): Promise<string> {
  return unwrap(await supabase.rpc('join_squad', { code })) as string;
}

export async function fetchSquad(squadId: string): Promise<{ squad: Squad; members: SquadMember[] } | null> {
  const squad = unwrap(await supabase.from('squads').select('*').eq('id', squadId).maybeSingle()) as Squad | null;
  if (!squad) return null;
  const members = unwrap(
    await supabase
      .from('squad_members')
      .select('squad_id, user_id, joined_at, profile:profiles(*)')
      .eq('squad_id', squadId)
      .order('joined_at')
  ) as unknown as SquadMember[];
  return { squad, members };
}

export async function renameSquad(squadId: string, name: string) {
  unwrap(await supabase.from('squads').update({ name }).eq('id', squadId));
}

export async function deleteSquad(squadId: string) {
  unwrap(await supabase.from('squads').delete().eq('id', squadId));
}

export async function removeMember(squadId: string, userId: string) {
  unwrap(await supabase.from('squad_members').delete().eq('squad_id', squadId).eq('user_id', userId));
}

export async function regenerateInvite(squadId: string): Promise<string> {
  return unwrap(await supabase.rpc('regenerate_invite_code', { target_squad: squadId })) as string;
}

export async function fetchVotes(squadId: string): Promise<SquadVote[]> {
  return unwrap(await supabase.from('squad_votes').select('*').eq('squad_id', squadId)) as SquadVote[];
}

export async function castVote(squadId: string, gameId: string) {
  unwrap(await supabase.from('squad_votes').insert({ squad_id: squadId, game_id: gameId }));
}

export async function withdrawVote(squadId: string, gameId: string, userId: string) {
  unwrap(
    await supabase.from('squad_votes').delete().eq('squad_id', squadId).eq('game_id', gameId).eq('user_id', userId)
  );
}

export async function clearVotes(squadId: string) {
  unwrap(await supabase.from('squad_votes').delete().eq('squad_id', squadId));
}

/**
 * Live votes. After a member votes, their browser broadcasts an empty
 * "votes-changed" ping on the squad's channel and everyone else refetches the
 * votes through the normal, RLS-protected query. The ping carries no data, so
 * nothing private travels over the channel. (Publishing squad_votes with
 * postgres_changes would leak: Realtime doesn't apply RLS to DELETE events.)
 */
export function subscribeToVotes(squadId: string, onChange: () => void) {
  const channel = supabase
    .channel(`squad:${squadId}`, { config: { broadcast: { self: false } } })
    .on('broadcast', { event: 'votes-changed' }, onChange)
    .subscribe();
  return {
    notify: () => {
      void channel.send({ type: 'broadcast', event: 'votes-changed', payload: {} });
    },
    unsubscribe: () => {
      void supabase.removeChannel(channel);
    },
  };
}
