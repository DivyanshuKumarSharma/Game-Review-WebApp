// import-game: search RAWG and add games to the catalogue on behalf of a
// signed-in player. The RAWG key and the service role key stay here on the
// server. Every call is authenticated and rate limited per user in Postgres.
//
// Secrets: RAWG_API_KEY (required), ALLOWED_ORIGINS (comma-separated site
// origins; defaults to the Vite dev and preview servers).
// SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY are provided
// by Supabase.

import { createClient } from 'npm:@supabase/supabase-js@2';
import { BadRequest, corsHeaders, mapRawgDetail, mapSearchResult, parseRequest, type RawgGame } from './rawg.ts';

const RAWG_API = 'https://api.rawg.io/api';
const LIMITS = {
  search: { bucket: 'rawg-search', limit: 60, windowSeconds: 3600 },
  import: { bucket: 'rawg-import', limit: 20, windowSeconds: 86400 },
} as const;

const allowList = (Deno.env.get('ALLOWED_ORIGINS') ?? 'http://localhost:5173,http://localhost:4173')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false },
});

function json(body: unknown, status: number, cors: Record<string, string>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

async function rawg(path: string, params: Record<string, string>) {
  const key = Deno.env.get('RAWG_API_KEY');
  if (!key) throw new Error('RAWG_API_KEY is not set');
  const url = new URL(`${RAWG_API}${path}`);
  url.search = new URLSearchParams({ ...params, key }).toString();
  const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`RAWG responded ${res.status}`);
  return res.json();
}

async function currentUser(req: Request) {
  const authorization = req.headers.get('Authorization');
  if (!authorization) return null;
  const client = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false },
  });
  const { data } = await client.auth.getUser();
  return data.user;
}

async function withinLimit(userId: string, kind: keyof typeof LIMITS) {
  const { bucket, limit, windowSeconds } = LIMITS[kind];
  const { data, error } = await admin.rpc('consume_rate_limit', {
    p_user: userId,
    p_bucket: bucket,
    p_limit: limit,
    p_window_seconds: windowSeconds,
  });
  if (error) throw error;
  return data === true;
}

Deno.serve(async (req) => {
  const cors = corsHeaders(req.headers.get('Origin'), allowList);
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405, cors);

  const user = await currentUser(req);
  if (!user) return json({ error: 'Sign in to add games', code: 'PT401' }, 401, cors);

  let request;
  try {
    request = parseRequest(await req.json());
  } catch (error) {
    const message = error instanceof BadRequest ? error.message : 'Expected a JSON body';
    return json({ error: message, code: 'PT400' }, 400, cors);
  }

  try {
    if (request.action === 'search') {
      if (!(await withinLimit(user.id, 'search'))) {
        return json({ error: 'Too many searches. Try again later.', code: 'PT429' }, 429, cors);
      }
      const data = await rawg('/games', { search: request.query, page_size: '8', search_precise: 'true' });
      const results = ((data.results ?? []) as RawgGame[]).map(mapSearchResult);

      const ids = results.map((r) => r.rawgId);
      const { data: existing } = ids.length
        ? await admin.from('games').select('rawg_id, slug').in('rawg_id', ids)
        : { data: [] };
      const slugByRawgId = new Map((existing ?? []).map((g) => [g.rawg_id as number, g.slug as string]));

      return json(
        { results: results.map((r) => ({ ...r, alreadyAdded: slugByRawgId.get(r.rawgId) ?? null })) },
        200,
        cors
      );
    }

    const { data: existing } = await admin
      .from('games')
      .select('slug')
      .eq('rawg_id', request.rawgId)
      .maybeSingle();
    if (existing) return json({ slug: existing.slug }, 200, cors);

    if (!(await withinLimit(user.id, 'import'))) {
      return json({ error: 'You can add 20 games a day. Try again tomorrow.', code: 'PT429' }, 429, cors);
    }

    const detail = (await rawg(`/games/${request.rawgId}`, {})) as RawgGame;
    const { data: inserted, error } = await admin
      .from('games')
      .insert({ ...mapRawgDetail(detail), added_by: user.id })
      .select('slug')
      .single();

    if (error?.code === '23505') {
      // Someone added the same game a moment ago.
      const { data: raced } = await admin.from('games').select('slug').eq('rawg_id', request.rawgId).single();
      return json({ slug: raced?.slug }, 200, cors);
    }
    if (error) throw error;
    return json({ slug: inserted.slug }, 201, cors);
  } catch (error) {
    console.error('import-game failed', error);
    return json({ error: "Couldn't reach RAWG right now. Try again in a minute.", code: 'PT502' }, 502, cors);
  }
});
