import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { anon, createDatabase, fails, isolated, run, signUp, superuser, user, reviewInsert } from './harness';

// Replays every migration over a replica of the production schema as it was
// found (RLS off, anon holding every privilege, nullable columns, timestamps
// without a time zone), to prove the upgrade works on the real database and
// keeps its data.

const productionSchema = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), 'production-2026-11-schema.sql'),
  'utf8'
);

let db: PGlite;

beforeAll(async () => {
  db = await createDatabase({ baseSchema: productionSchema });
});

const test = (name: string, fn: () => Promise<void>) => it(name, () => isolated(db, fn));

describe('upgrading the production schema', () => {
  test('turns row-level security on for both tables', async () => {
    const { rows } = await run<{ relname: string; relrowsecurity: boolean }>(
      db, superuser,
      `select relname, relrowsecurity from pg_class where oid in ('public.games'::regclass, 'public.reviews'::regclass) order by relname`
    );
    expect(rows).toEqual([
      { relname: 'games', relrowsecurity: true },
      { relname: 'reviews', relrowsecurity: true },
    ]);
  });

  test('anonymous visitors can no longer delete, edit or truncate', async () => {
    expect((await fails(db, anon, `delete from public.games`)).code).toBe('42501');
    expect((await fails(db, anon, `update public.reviews set rating = 1`)).code).toBe('42501');
    expect((await fails(db, anon, `truncate public.reviews`)).code).toBe('42501');
  });

  test('keeps every game and review, and anyone can still read them', async () => {
    const games = await run<{ n: number }>(db, anon, `select count(*)::int as n from public.games_with_stats`);
    const reviews = await run<{ rating: number; user_name: string }>(db, anon, `select rating, user_name from public.reviews`);
    expect(games.rows[0].n).toBe(3);
    expect(reviews.rows).toEqual([{ rating: 9, user_name: 'early_tester' }]);
  });

  test('converts timestamps to timestamptz without shifting them', async () => {
    const { rows } = await run<{ type: string; created: string }>(
      db, superuser,
      `select pg_typeof(created_at)::text as type, to_char(created_at at time zone 'utc', 'YYYY-MM-DD HH24:MI') as created
       from public.reviews`
    );
    expect(rows[0]).toEqual({ type: 'timestamp with time zone', created: '2026-03-28 08:46' });
  });

  test('stores review ratings as whole numbers with the 1–10 check', async () => {
    const id = await signUp(db);
    const insert = reviewInsert('20000000-0000-4000-8000-000000000002', id, 11);
    expect((await fails(db, user(id), insert.sql, insert.params)).code).toBe('23514');
  });

  test('gives imported and hand-added games slugs', async () => {
    const { rows } = await run<{ slug: string }>(db, anon, `select slug from public.games order by created_at`);
    expect(rows.map((r) => r.slug)).toEqual(['the-witcher-3-wild-hunt', 'portal-2', 'added-by-hand']);
  });

  test('rescales old 0–5 RAWG seed scores and clears slug descriptions, leaving other games alone', async () => {
    const { rows } = await run<{ slug: string; story_score: string; description: string }>(
      db, anon, `select slug, story_score, description from public.games order by created_at`
    );
    expect(rows.map((r) => [r.slug, Number(r.story_score), r.description])).toEqual([
      ['the-witcher-3-wild-hunt', 9.3, ''], // above 5: already on the 0–10 scale, not doubled
      ['portal-2', 6.2, ''], // 3.07 → 3.1 (numeric(4,1)) → doubled
      ['added-by-hand', 7, 'Typed into the form'], // no rawg_id: untouched
    ]);
  });

  test('keeps a single unique index on rawg_id', async () => {
    const { rows } = await run<{ n: number }>(
      db, superuser,
      `select count(*)::int as n from pg_indexes
       where schemaname = 'public' and tablename = 'games' and indexdef ilike '%unique%(rawg_id)%'`
    );
    expect(rows[0].n).toBe(1);
  });

  test('signed-in reviews work end to end on the upgraded schema', async () => {
    const id = await signUp(db, 'first_real_user');
    const insert = reviewInsert('20000000-0000-4000-8000-000000000002', id, 7);
    const { rows } = await run<{ user_name: string }>(db, user(id), insert.sql, insert.params);
    expect(rows[0].user_name).toBe('first_real_user');
  });
});
