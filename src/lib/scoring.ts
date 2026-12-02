import {
  CATEGORIES,
  type Category,
  type CategoryScores,
  type GameWithStats,
  type Review,
  type Taste,
  reviewScores,
} from '../types';

// Everything that turns ratings into rankings lives here as pure functions, so
// it can be unit tested without a database or a browser.

/** How many reviews the seeded (RAWG or admin-entered) scores count as. */
export const PRIOR_REVIEWS = 2;

/** Reviews a game needs before the leaderboard trusts its own average. */
export const LEADERBOARD_CONFIDENCE = 3;

export const EQUAL_TASTE: Taste = { gameplay: 5, graphics: 5, story: 5, sound: 5, value: 5 };

const round1 = (n: number) => Math.round(n * 10) / 10;
const mean = (values: number[]) => values.reduce((sum, v) => sum + v, 0) / values.length;

function seedScores(game: GameWithStats): CategoryScores {
  return {
    gameplay: Number(game.gameplay_score),
    graphics: Number(game.graphics_score),
    story: Number(game.story_score),
    sound: Number(game.sound_score),
    value: Number(game.value_score),
  };
}

function hasSeed(game: GameWithStats) {
  return CATEGORIES.some((c) => seedScores(game)[c] > 0);
}

function reviewAverages(game: GameWithStats): CategoryScores | null {
  if (!game.review_count) return null;
  const values = {
    gameplay: game.avg_gameplay,
    graphics: game.avg_graphics,
    story: game.avg_story,
    sound: game.avg_sound,
    value: game.avg_value,
  };
  if (CATEGORIES.some((c) => values[c] == null)) return null;
  return Object.fromEntries(CATEGORIES.map((c) => [c, Number(values[c])])) as CategoryScores;
}

/**
 * The best estimate of a game's five category scores. Reviews are blended
 * with the seeded scores as if the seed were PRIOR_REVIEWS extra reviews, so
 * one enthusiastic review can't swing a game from 6 to 10 on its own. With no
 * seed and no reviews there is nothing to go on, so this returns null.
 */
export function categoryScores(game: GameWithStats): CategoryScores | null {
  const reviews = reviewAverages(game);
  const seeded = hasSeed(game);
  if (!reviews && !seeded) return null;
  if (!reviews) return seedScores(game);
  if (!seeded) return reviews;

  const n = game.review_count;
  const seed = seedScores(game);
  return Object.fromEntries(
    CATEGORIES.map((c) => [c, round1((n * reviews[c] + PRIOR_REVIEWS * seed[c]) / (n + PRIOR_REVIEWS))])
  ) as CategoryScores;
}

/** The overall score to show for a game: the review average, or the seeded estimate. */
export function displayScore(game: GameWithStats): { value: number; estimated: boolean } | null {
  if (game.review_count > 0 && game.avg_rating != null) {
    return { value: round1(Number(game.avg_rating)), estimated: false };
  }
  if (hasSeed(game)) {
    return { value: round1(mean(CATEGORIES.map((c) => seedScores(game)[c]))), estimated: true };
  }
  return null;
}

/** Taste Match: the category scores weighted by how much this player cares about each. */
export function personalScore(scores: CategoryScores, taste: Taste): number {
  const weightSum = CATEGORIES.reduce((sum, c) => sum + taste[c], 0);
  if (weightSum === 0) return round1(mean(CATEGORIES.map((c) => scores[c])));
  const total = CATEGORIES.reduce((sum, c) => sum + taste[c] * scores[c], 0);
  return round1(total / weightSum);
}

export interface MatchReason {
  category: Category;
  score: number;
  kind: 'strength' | 'weakness';
}

/**
 * Why a game does or doesn't suit someone: up to two strong categories they
 * care about, and at most one weak one.
 */
export function matchReasons(scores: CategoryScores, taste: Taste): MatchReason[] {
  const byImportance = [...CATEGORIES].sort((a, b) => taste[b] - taste[a] || scores[b] - scores[a]);
  const important = byImportance.filter((c) => taste[c] >= 6);
  const considered = important.length > 0 ? important : byImportance.slice(0, 2);

  const strengths = considered
    .filter((c) => scores[c] >= 8)
    .sort((a, b) => scores[b] - scores[a])
    .slice(0, 2)
    .map((c): MatchReason => ({ category: c, score: scores[c], kind: 'strength' }));
  const weaknesses = considered
    .filter((c) => scores[c] < 6)
    .sort((a, b) => scores[a] - scores[b])
    .slice(0, 1)
    .map((c): MatchReason => ({ category: c, score: scores[c], kind: 'weakness' }));
  return [...strengths, ...weaknesses];
}

function pearson(xs: number[], ys: number[]): number | null {
  const mx = mean(xs);
  const my = mean(ys);
  let cov = 0;
  let vx = 0;
  let vy = 0;
  for (let i = 0; i < xs.length; i++) {
    cov += (xs[i] - mx) * (ys[i] - my);
    vx += (xs[i] - mx) ** 2;
    vy += (ys[i] - my) ** 2;
  }
  if (vx === 0 || vy === 0) return null;
  return cov / Math.sqrt(vx * vy);
}

/**
 * How alike two players' tastes are, from 0 to 100: the cosine similarity of
 * their weight vectors. It compares what each person prioritises, not how
 * strongly they set the sliders, so (2,2,8,2,2) and (4,4,10,4,4) score high.
 */
export function tasteSimilarity(a: Taste, b: Taste): number {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (const c of CATEGORIES) {
    dot += a[c] * b[c];
    na += a[c] ** 2;
    nb += b[c] ** 2;
  }
  if (na === 0 || nb === 0) return 0;
  return Math.round((dot / Math.sqrt(na * nb)) * 100);
}

export const MIN_REVIEWS_TO_INFER = 3;

export type InferredTaste =
  | { ok: true; taste: Taste; basedOn: number }
  | { ok: false; reason: 'too-few-reviews' | 'no-variation'; basedOn: number };

/**
 * Learns what someone cares about from their own reviews: the more a
 * category's rating moves with their overall rating, the more it matters to
 * them. A category whose ratings never vary carries no signal and gets a
 * neutral weight of 5.
 */
export function inferTaste(reviews: Review[]): InferredTaste {
  const basedOn = reviews.length;
  if (basedOn < MIN_REVIEWS_TO_INFER) return { ok: false, reason: 'too-few-reviews', basedOn };

  const overall = reviews.map((r) => r.rating);
  if (new Set(overall).size === 1) return { ok: false, reason: 'no-variation', basedOn };

  const taste = {} as Taste;
  for (const c of CATEGORIES) {
    const r = pearson(reviews.map((rev) => reviewScores(rev)[c]), overall);
    taste[c] = r == null ? 5 : Math.round(Math.max(0, r) * 10);
  }
  if (CATEGORIES.every((c) => taste[c] === 0)) return { ok: false, reason: 'no-variation', basedOn };
  return { ok: true, taste, basedOn };
}

// ---------------------------------------------------------------------------
// Lists
// ---------------------------------------------------------------------------

const reviewed = (games: GameWithStats[]) =>
  games.filter((g) => g.review_count > 0 && g.avg_rating != null);

export function topRated(games: GameWithStats[], limit = 6) {
  return reviewed(games)
    .sort((a, b) => Number(b.avg_rating) - Number(a.avg_rating) || b.review_count - a.review_count)
    .slice(0, limit);
}

/** Good scores and a number of reviews: average × ln(reviews + 1). */
export function trendingScore(game: GameWithStats) {
  return Number(game.avg_rating ?? 0) * Math.log(game.review_count + 1);
}

export function trending(games: GameWithStats[], limit = 6) {
  return reviewed(games)
    .sort((a, b) => trendingScore(b) - trendingScore(a))
    .slice(0, limit);
}

/** Highly rated (8+) but reviewed by fewer than five people. */
export function hiddenGems(games: GameWithStats[], limit = 6) {
  return reviewed(games)
    .filter((g) => g.review_count < 5 && Number(g.avg_rating) >= 8)
    .sort((a, b) => Number(b.avg_rating) - Number(a.avg_rating))
    .slice(0, limit);
}

/**
 * Leaderboard ranking with a Bayesian average, the same idea as IMDb's top
 * 250: each game's average is pulled towards the site-wide average until it
 * has LEADERBOARD_CONFIDENCE reviews, so a single 10/10 can't take first place.
 */
export function leaderboard(games: GameWithStats[]) {
  const ranked = reviewed(games);
  if (ranked.length === 0) return [];
  const totalReviews = ranked.reduce((sum, g) => sum + g.review_count, 0);
  const siteAverage = ranked.reduce((sum, g) => sum + Number(g.avg_rating) * g.review_count, 0) / totalReviews;
  const m = LEADERBOARD_CONFIDENCE;

  return ranked
    .map((game) => {
      const v = game.review_count;
      const weighted = (v / (v + m)) * Number(game.avg_rating) + (m / (v + m)) * siteAverage;
      return { game, weighted: Math.round(weighted * 100) / 100 };
    })
    .sort((a, b) => b.weighted - a.weighted || b.game.review_count - a.game.review_count)
    .map((entry, index) => ({ ...entry, rank: index + 1 }));
}

export interface PersonalPick {
  game: GameWithStats;
  score: number;
  reasons: MatchReason[];
}

/** Games ranked by Taste Match for one player, leaving out games they've reviewed. */
export function forYou(
  games: GameWithStats[],
  taste: Taste,
  options: { exclude?: Set<string>; limit?: number } = {}
): PersonalPick[] {
  const picks: PersonalPick[] = [];
  for (const game of games) {
    if (options.exclude?.has(game.id)) continue;
    const scores = categoryScores(game);
    if (!scores) continue;
    picks.push({ game, score: personalScore(scores, taste), reasons: matchReasons(scores, taste) });
  }
  return picks
    .sort((a, b) => b.score - a.score || b.game.review_count - a.game.review_count)
    .slice(0, options.limit ?? picks.length);
}

// ---------------------------------------------------------------------------
// Squad picker
// ---------------------------------------------------------------------------

export type GroupStrategy = 'average' | 'least-misery';

export interface SquadMemberTaste {
  userId: string;
  username: string;
  taste: Taste;
  platforms: string[];
}

export interface MemberFit {
  userId: string;
  username: string;
  score: number;
  /** 'review' when this member has already rated the game; their real rating is used. */
  source: 'predicted' | 'review';
}

export interface GroupPick {
  game: GameWithStats;
  score: number;
  average: number;
  lowest: MemberFit;
  fits: MemberFit[];
  playedBy: string[];
}

export interface GroupOptions {
  strategy: GroupStrategy;
  /** Only games every member can play, judged by the platforms on their profile. */
  sharedPlatformsOnly: boolean;
  /** Leave out games anyone in the squad has already reviewed. */
  hidePlayed: boolean;
  /** Each member's existing rating, keyed by game id then user id. */
  ratings: Map<string, Map<string, number>>;
}

/** True when every member who listed platforms owns one the game runs on. */
export function playableByAll(game: GameWithStats, members: SquadMemberTaste[]) {
  if (game.platform.length === 0) return true;
  return members.every(
    (m) => m.platforms.length === 0 || m.platforms.some((p) => game.platform.includes(p))
  );
}

/**
 * Ranks games for a group. Each member's fit is their Taste Match score, or
 * their actual rating if they've reviewed the game. 'average' maximises the
 * group's mean; 'least-misery' maximises the unhappiest member's score, so
 * nobody gets stuck playing something they'll hate.
 */
export function rankForGroup(
  games: GameWithStats[],
  members: SquadMemberTaste[],
  options: GroupOptions
): GroupPick[] {
  if (members.length === 0) return [];
  const picks: GroupPick[] = [];

  for (const game of games) {
    const scores = categoryScores(game);
    if (!scores) continue;
    if (options.sharedPlatformsOnly && !playableByAll(game, members)) continue;

    const ratings = options.ratings.get(game.id);
    const playedBy = members.filter((m) => ratings?.has(m.userId)).map((m) => m.username);
    if (options.hidePlayed && playedBy.length > 0) continue;

    const fits = members.map((m): MemberFit => {
      const actual = ratings?.get(m.userId);
      return actual != null
        ? { userId: m.userId, username: m.username, score: actual, source: 'review' }
        : { userId: m.userId, username: m.username, score: personalScore(scores, m.taste), source: 'predicted' };
    });
    const average = round1(mean(fits.map((f) => f.score)));
    const lowest = fits.reduce((low, f) => (f.score < low.score ? f : low));
    picks.push({
      game,
      fits,
      average,
      lowest,
      playedBy,
      score: options.strategy === 'average' ? average : lowest.score,
    });
  }

  return picks.sort((a, b) => b.score - a.score || b.average - a.average || b.game.review_count - a.game.review_count);
}

/**
 * Picks one item at random, favouring higher scores: weight = (score − 5)²,
 * so a 9 is four times as likely as a 7 and anything at 5 or below is a long
 * shot. Used by the squad page's spin button.
 */
export function pickWeighted<T extends { score: number }>(items: T[], random: () => number = Math.random): T | null {
  if (items.length === 0) return null;
  const weights = items.map((item) => Math.max(0, item.score - 5) ** 2 + 0.05);
  const total = weights.reduce((sum, w) => sum + w, 0);
  let roll = random() * total;
  for (let i = 0; i < items.length; i++) {
    roll -= weights[i];
    if (roll < 0) return items[i];
  }
  return items[items.length - 1];
}

/**
 * What the spin button chooses from. Once anyone has voted, only voted games
 * are in the running, weighted by votes (each vote adds 2 to the score the
 * weighting uses). Before that, it's the top `size` group picks.
 */
export function spinPool<T extends { score: number; game: { id: string } }>(
  picks: T[],
  voteCounts: Map<string, number>,
  size = 8
): T[] {
  const voted = picks.filter((p) => (voteCounts.get(p.game.id) ?? 0) > 0);
  if (voted.length > 0) return voted.map((p) => ({ ...p, score: 5 + 2 * (voteCounts.get(p.game.id) ?? 0) }));
  return picks.slice(0, size);
}

// ---------------------------------------------------------------------------
// Versus
// ---------------------------------------------------------------------------

export interface CategoryDuel {
  category: Category;
  a: number;
  b: number;
  winner: 'a' | 'b' | 'tie';
}

/** Category-by-category comparison. Differences under 0.3 count as a tie. */
export function compareScores(a: CategoryScores, b: CategoryScores): CategoryDuel[] {
  return CATEGORIES.map((category) => {
    const diff = a[category] - b[category];
    return {
      category,
      a: a[category],
      b: b[category],
      winner: Math.abs(diff) < 0.3 ? 'tie' : diff > 0 ? 'a' : 'b',
    };
  });
}
