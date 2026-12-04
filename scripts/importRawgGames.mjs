// Imports games from RAWG into Supabase. Runs on your machine, never in the
// browser, with the service role key (it bypasses row-level security, which
// upserting needs). Never put that key in a VITE_ variable: Vite ships those
// to the browser.
//
//   node scripts/importRawgGames.mjs --top 5000            import RAWG's 5,000 most-added games
//   node scripts/importRawgGames.mjs --top 5000 --dry-run  only count what an import would fetch
//   node scripts/importRawgGames.mjs --backfill            fill in details (description, developer,
//                                                          publisher) for games that lack them
//   node scripts/importRawgGames.mjs --backfill --all      re-fetch details for every RAWG game
//
// Games already in the catalogue are skipped, so an interrupted import can be
// run again and picks up where it stopped. Adults-only games are left out.
//
// RAWG's free key allows 20,000 requests a month, shared with the site's game
// search. Each new game costs one request, plus one per 40 games for the list.
// --budget (default 6000) stops the script before it uses more than that.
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

const PAGE_SIZE = 40; // RAWG's largest page
const CONCURRENCY = 4; // detail requests in flight at once
const ADULT_TAGS = new Set(['nsfw', 'hentai']);

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

class QuotaError extends Error {}

let requests = 0;
let budget = 6000;

async function rawg(path, params = {}) {
  const url = new URL(`https://api.rawg.io/api${path}`);
  url.search = new URLSearchParams({ ...params, key: RAWG_API_KEY }).toString();
  for (let attempt = 1; ; attempt++) {
    if (requests >= budget) throw new QuotaError(`Stopped at the request budget (${budget}). Raise it with --budget.`);
    requests += 1;
    const res = await fetch(url, { signal: AbortSignal.timeout(15_000) });
    if (res.ok) return res.json();
    if (res.status === 401 || res.status === 403) {
      throw new QuotaError(`RAWG refused the key (${res.status}). Check RAWG_API_KEY or this month's quota.`);
    }
    if ((res.status === 429 || res.status >= 500) && attempt < 4) {
      const wait = Number(res.headers.get('retry-after')) * 1000 || 2000 * attempt;
      await sleep(wait);
      continue;
    }
    throw new Error(`RAWG ${path} failed: ${res.status} ${res.statusText}`);
  }
}

/** Runs fn over items, CONCURRENCY at a time, and keeps the input order. */
async function mapPool(items, fn) {
  const results = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, items.length) }, worker));
  return results;
}

function isAdultOnly(game) {
  return game.esrb_rating?.slug === 'adults-only' || (game.tags ?? []).some((tag) => ADULT_TAGS.has(tag.slug));
}

async function existingRawgIds() {
  const ids = new Set();
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from('games')
      .select('rawg_id')
      .not('rawg_id', 'is', null)
      .range(from, from + 999);
    if (error) throw error;
    for (const row of data) ids.add(row.rawg_id);
    if (data.length < 1000) return ids;
  }
}

async function importTop(top, dryRun) {
  const have = await existingRawgIds();
  const pages = Math.ceil(top / PAGE_SIZE);
  const totals = { added: 0, existing: 0, adult: 0, failed: 0 };
  console.log(`Catalogue has ${have.size} RAWG games. Looking at RAWG's top ${top} (${pages} pages)${dryRun ? ', dry run' : ''}.`);

  for (let page = 1; page <= pages; page++) {
    const list = await rawg('/games', { ordering: '-added', page: String(page), page_size: String(PAGE_SIZE) });
    const results = (list.results ?? []).slice(0, top - (page - 1) * PAGE_SIZE);
    const fresh = [];
    for (const game of results) {
      if (have.has(game.id)) totals.existing += 1;
      else if (isAdultOnly(game)) totals.adult += 1;
      else fresh.push(game);
    }

    let added = 0;
    if (dryRun) {
      added = fresh.length;
    } else if (fresh.length) {
      // The list has no description, developers or publishers: fetch each game's details.
      const rows = await mapPool(fresh, async (game) => {
        try {
          return mapRawgDetail(await rawg(`/games/${game.id}`));
        } catch (err) {
          if (err instanceof QuotaError) throw err;
          console.warn(`  Skipped ${game.name} (${game.id}): ${err.message}`);
          totals.failed += 1;
          return null;
        }
      });
      const ready = rows.filter(Boolean);
      if (ready.length) {
        // Upsert on rawg_id: a friend may have added the same game a moment ago.
        const { data, error } = await supabase.from('games').upsert(ready, { onConflict: 'rawg_id' }).select('rawg_id');
        if (error) throw error;
        added = data.length;
        for (const row of data) have.add(row.rawg_id);
      }
    }
    totals.added += added;
    console.log(`Page ${page}/${pages}: ${added} ${dryRun ? 'to add' : 'added'}, ${requests} RAWG requests so far`);
    if (results.length < PAGE_SIZE) break; // RAWG ran out of games
  }

  console.log(
    `${dryRun ? 'Would add' : 'Added'} ${totals.added} games. Already in the catalogue: ${totals.existing}. ` +
      `Adults-only, left out: ${totals.adult}. Failed: ${totals.failed}. RAWG requests used: ${requests}.`
  );
  if (dryRun) console.log(`A real run would use about ${requests + totals.added} requests.`);
}

async function backfill(all) {
  let query = supabase.from('games').select('rawg_id, title').not('rawg_id', 'is', null);
  if (!all) query = query.or('description.is.null,description.eq.');
  const { data: games, error } = await query;
  if (error) throw error;
  console.log(`Backfilling ${games.length} games${all ? '' : ' that have no description'}.`);

  let done = 0;
  await mapPool(games, async ({ rawg_id: rawgId, title }) => {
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
      if (err instanceof QuotaError) throw err;
      console.warn(`  Skipped ${title} (${rawgId}): ${err.message}`);
    }
  });
  console.log(`Backfilled ${done} of ${games.length} games. RAWG requests used: ${requests}.`);
}

function numberArg(args, name, fallback, max) {
  const i = args.indexOf(name);
  if (i < 0) return fallback;
  const value = Number(args[i + 1]);
  if (!Number.isInteger(value) || value < 1 || value > max) throw new Error(`${name} must be a whole number from 1 to ${max}`);
  return value;
}

const args = process.argv.slice(2);
budget = numberArg(args, '--budget', 6000, 20000);
try {
  if (args.includes('--backfill')) {
    await backfill(args.includes('--all'));
  } else {
    const top = numberArg(args, '--top', 0, 20000);
    if (!top) throw new Error('Say how many games to import, for example: --top 5000');
    await importTop(top, args.includes('--dry-run'));
  }
} catch (err) {
  if (!(err instanceof QuotaError)) throw err;
  console.error(`${err.message} Requests used: ${requests}. Run the same command again later to continue.`);
  process.exitCode = 1;
}
