// Imports games from RAWG into Supabase. Runs on your machine, never in the
// browser, with the service role key (it bypasses row-level security, which
// upserting needs). Never put that key in a VITE_ variable: Vite ships those
// to the browser.
//
//   node scripts/importRawgGames.mjs              import the top 5 pages (100 games)
//   node scripts/importRawgGames.mjs --pages 10   import the top 10 pages
//   node scripts/importRawgGames.mjs --backfill   re-fetch details (description,
//                                                 developer, publisher) for games
//                                                 already imported
//
// The RAWG → row mapping is shared with the import-game Edge Function and unit
// tested there. Node 22.18+ runs the TypeScript import directly.

import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';
import { mapRawgDetail } from '../supabase/functions/import-game/rawg.ts';

const SUPABASE_URL = process.env.VITE_SUPABASE_URL;
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const RAWG_API_KEY = process.env.RAWG_API_KEY;

if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY || !RAWG_API_KEY) {
  throw new Error(
    'Missing environment variables: VITE_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and RAWG_API_KEY are all required'
  );
}

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function rawg(path, params = {}) {
  const url = new URL(`https://api.rawg.io/api${path}`);
  url.search = new URLSearchParams({ ...params, key: RAWG_API_KEY }).toString();
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
    if (res.ok) return res.json();
    if (res.status >= 500 && attempt < 3) {
      await sleep(1000 * attempt);
      continue;
    }
    throw new Error(`RAWG ${path} failed: ${res.status} ${res.statusText}`);
  }
}

/** Upserts on rawg_id, so running again updates games instead of duplicating them. */
async function upsert(rows) {
  const { data, error } = await supabase.from('games').upsert(rows, { onConflict: 'rawg_id' }).select('id');
  if (error) throw error;
  return data.length;
}

async function importPages(pages) {
  for (let page = 1; page <= pages; page++) {
    const list = await rawg('/games', { page: String(page), page_size: '20' });
    const rows = [];
    // The list endpoint has no description, developers or publishers; fetch each game's details.
    for (const game of list.results ?? []) {
      rows.push(mapRawgDetail(await rawg(`/games/${game.id}`)));
      await sleep(150);
    }
    console.log(`Page ${page}: upserted ${await upsert(rows)} games`);
  }
}

async function backfill() {
  const { data: games, error } = await supabase.from('games').select('rawg_id, title').not('rawg_id', 'is', null);
  if (error) throw error;
  let done = 0;
  for (const { rawg_id: rawgId, title } of games) {
    try {
      const detail = mapRawgDetail(await rawg(`/games/${rawgId}`));
      // Keep the existing scores: they may have been adjusted. Fill in the details.
      const { error: updateError } = await supabase
        .from('games')
        .update({
          description: detail.description,
          developer: detail.developer,
          publisher: detail.publisher,
          genre: detail.genre,
          platform: detail.platform,
          image_url: detail.image_url,
          release_date: detail.release_date,
        })
        .eq('rawg_id', rawgId);
      if (updateError) throw updateError;
      done += 1;
    } catch (err) {
      console.warn(`Skipped ${title} (${rawgId}): ${err.message}`);
    }
    await sleep(150);
  }
  console.log(`Backfilled ${done} of ${games.length} games`);
}

const args = process.argv.slice(2);
if (args.includes('--backfill')) {
  await backfill();
} else {
  const pagesIndex = args.indexOf('--pages');
  const pages = pagesIndex >= 0 ? Number(args[pagesIndex + 1]) : 5;
  if (!Number.isInteger(pages) || pages < 1 || pages > 50) throw new Error('--pages must be between 1 and 50');
  await importPages(pages);
}
