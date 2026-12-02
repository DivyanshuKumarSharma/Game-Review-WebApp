// Pure helpers for the import-game Edge Function: request parsing and RAWG →
// games-row mapping. No Deno or network APIs here, so Vitest can test it.

export type ImportRequest =
  | { action: 'search'; query: string }
  | { action: 'import'; rawgId: number };

export class BadRequest extends Error {}

export function parseRequest(body: unknown): ImportRequest {
  if (!body || typeof body !== 'object') throw new BadRequest('Expected a JSON body');
  const { action, query, rawgId } = body as Record<string, unknown>;

  if (action === 'search') {
    if (typeof query !== 'string') throw new BadRequest('query must be a string');
    const trimmed = query.trim();
    if (trimmed.length < 2 || trimmed.length > 80) throw new BadRequest('query must be 2–80 characters');
    return { action, query: trimmed };
  }

  if (action === 'import') {
    if (typeof rawgId !== 'number' || !Number.isSafeInteger(rawgId) || rawgId <= 0) {
      throw new BadRequest('rawgId must be a positive integer');
    }
    return { action, rawgId };
  }

  throw new BadRequest("action must be 'search' or 'import'");
}

interface RawgNamed {
  name?: string;
}

interface RawgPlatformEntry {
  platform?: RawgNamed;
}

export interface RawgGame {
  id: number;
  name?: string;
  released?: string | null;
  background_image?: string | null;
  rating?: number | null;
  metacritic?: number | null;
  description_raw?: string | null;
  platforms?: RawgPlatformEntry[] | null;
  genres?: RawgNamed[] | null;
  developers?: RawgNamed[] | null;
  publishers?: RawgNamed[] | null;
}

const clip = (value: string, max: number) => (value.length > max ? value.slice(0, max - 1).trimEnd() + '…' : value);

function httpsOnly(url: string | null | undefined) {
  return typeof url === 'string' && url.startsWith('https://') ? url : '';
}

function platformNames(game: RawgGame) {
  return (game.platforms ?? [])
    .map((p) => p.platform?.name?.trim())
    .filter((name): name is string => Boolean(name))
    .map((name) => clip(name, 40))
    .slice(0, 20);
}

function isoDate(value: string | null | undefined) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null;
}

export interface SearchResult {
  rawgId: number;
  title: string;
  released: string | null;
  imageUrl: string;
  platforms: string[];
}

export function mapSearchResult(game: RawgGame): SearchResult {
  return {
    rawgId: game.id,
    title: clip(game.name?.trim() || 'Untitled', 120),
    released: isoDate(game.released),
    imageUrl: httpsOnly(game.background_image),
    platforms: platformNames(game),
  };
}

/**
 * RAWG rates games 0–5; the site scores 0–10. Unrated games fall back to the
 * Metacritic score, and to 0 (unknown) when there is neither.
 */
export function seedScore(game: Pick<RawgGame, 'rating' | 'metacritic'>) {
  if (game.rating && game.rating > 0) return Math.round(game.rating * 20) / 10;
  if (game.metacritic && game.metacritic > 0) return Math.round(game.metacritic) / 10;
  return 0;
}

/** A games-table row from a RAWG game-details response. */
export function mapRawgDetail(game: RawgGame) {
  const developer = clip(game.developers?.[0]?.name?.trim() || 'Unknown', 120);
  const score = seedScore(game);
  return {
    rawg_id: game.id,
    title: clip(game.name?.trim() || 'Untitled', 120),
    description: clip((game.description_raw ?? '').trim(), 5000),
    developer,
    publisher: clip(game.publishers?.[0]?.name?.trim() || developer, 120),
    genre: clip(game.genres?.[0]?.name?.trim() || 'Unknown', 60),
    platform: platformNames(game),
    image_url: httpsOnly(game.background_image),
    release_date: isoDate(game.released),
    gameplay_score: score,
    graphics_score: score,
    story_score: score,
    sound_score: score,
    value_score: score,
  };
}

/** Comma-separated allow-list; a request's Origin is echoed back only if listed. */
export function corsHeaders(origin: string | null, allowList: string[]): Record<string, string> {
  const headers: Record<string, string> = {
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };
  if (origin && allowList.includes(origin)) headers['Access-Control-Allow-Origin'] = origin;
  return headers;
}
