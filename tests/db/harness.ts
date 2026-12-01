import { PGlite } from '@electric-sql/pglite';
import { randomUUID } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const migrationsDir = join(root, 'supabase', 'migrations');

export type Actor =
  | { role: 'anon' }
  | { role: 'authenticated'; id: string }
  | { role: 'service_role' }
  | { role: 'postgres' };

export const anon: Actor = { role: 'anon' };
export const superuser: Actor = { role: 'postgres' };
export const serviceRole: Actor = { role: 'service_role' };
export const user = (id: string): Actor => ({ role: 'authenticated', id });

export interface DbError extends Error {
  code?: string;
}

/**
 * A fresh in-memory Postgres with the Supabase stub and every migration
 * applied in filename order. `baseSchema` runs before the first migration (to
 * replay migrations over an existing database); `seedBefore.sql` runs just
 * before the migration whose filename starts with `seedBefore.migration`, to
 * check how that migration treats existing data.
 */
export async function createDatabase(
  options: { baseSchema?: string; seedBefore?: { migration: string; sql: string } } = {}
) {
  const db = new PGlite();
  await db.exec(readFileSync(join(root, 'tests', 'db', 'supabase-stub.sql'), 'utf8'));
  if (options.baseSchema) await db.exec(options.baseSchema);

  const files = readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort();
  for (const file of files) {
    if (options.seedBefore && file.startsWith(options.seedBefore.migration)) {
      await db.exec(options.seedBefore.sql);
    }
    await db.exec(readFileSync(join(migrationsDir, file), 'utf8'));
  }
  return db;
}

/** Runs `fn` in a transaction that is always rolled back, so tests stay independent. */
export async function isolated(db: PGlite, fn: () => Promise<void>) {
  await db.exec('begin');
  try {
    await fn();
  } finally {
    await db.exec('rollback');
  }
}

let savepoint = 0;

/**
 * Runs one statement as `actor`, the way PostgREST does: switch role and set
 * the JWT subject for the current transaction. Must be called inside
 * `isolated`. A failed statement is rolled back to a savepoint so the test
 * can carry on.
 */
export async function run<T = Record<string, unknown>>(
  db: PGlite,
  actor: Actor,
  sql: string,
  params: unknown[] = []
) {
  const name = `sp_${++savepoint}`;
  await db.exec(`savepoint ${name}`);
  try {
    await db.exec('reset role');
    await db.query(`select set_config('request.jwt.claim.sub', $1, true)`, [
      actor.role === 'authenticated' ? actor.id : '',
    ]);
    if (actor.role !== 'postgres') {
      await db.exec(`set local role ${actor.role}`);
    }
    const result = await db.query<T>(sql, params);
    await db.exec('reset role');
    await db.exec(`release savepoint ${name}`);
    return result;
  } catch (error) {
    await db.exec(`rollback to savepoint ${name}`);
    await db.exec('reset role');
    throw error;
  }
}

/** Runs a statement that is expected to fail and returns the error. */
export async function fails(db: PGlite, actor: Actor, sql: string, params: unknown[] = []) {
  try {
    await run(db, actor, sql, params);
  } catch (error) {
    return error as DbError;
  }
  throw new Error(`Expected this statement to fail, but it succeeded:\n${sql}`);
}

let counter = 0;

/** Creates an auth user; the sign-up trigger gives them a profile. */
export async function signUp(db: PGlite, username?: string) {
  counter += 1;
  const id = randomUUID();
  await run(
    db,
    superuser,
    `insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)`,
    [id, `player${counter}@example.test`, JSON.stringify(username ? { username } : {})]
  );
  return id;
}

export async function makeAdmin(db: PGlite, id: string) {
  await run(db, superuser, `update public.profiles set role = 'admin' where id = $1`, [id]);
}

export async function addGame(db: PGlite, title: string, platform: string[] = ['PC']) {
  const result = await run<{ id: string; slug: string }>(
    db,
    superuser,
    `insert into public.games (title, description, developer, publisher, image_url, genre, platform)
     values ($1, 'A game', 'Dev', 'Pub', 'https://example.test/cover.jpg', 'Action', $2)
     returning id, slug`,
    [title, platform]
  );
  return result.rows[0];
}

export function reviewInsert(gameId: string, userId: string, rating = 8, title = 'Really good') {
  return {
    sql: `insert into public.reviews
            (game_id, user_id, title, content, rating,
             gameplay_rating, graphics_rating, story_rating, sound_rating, value_rating)
          values ($1, $2, $3, 'Had a great time with this one.', $4, 8, 7, 6, 9, 8)
          returning *`,
    params: [gameId, userId, title, rating],
  };
}
