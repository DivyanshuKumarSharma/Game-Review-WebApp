import { beforeAll, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import {
  addGame,
  anon,
  createDatabase,
  fails,
  isolated,
  makeAdmin,
  reviewInsert,
  run,
  signUp,
  serviceRole,
  superuser,
  user,
} from './harness';

// Data that exists before the accounts migration runs: two games with the same
// title (to check slug de-duplication), one with an empty image URL like some
// RAWG imports, and an anonymous review from the old schema.
const legacySeed = `
  insert into public.games (id, title, description, developer, publisher, image_url, genre, platform, created_at)
  values
    ('10000000-0000-4000-8000-000000000001', 'Hollow Knight', 'hollow-knight', 'Unknown', 'Unknown', 'https://example.test/hk.jpg', 'Platformer', '{PC}', now() - interval '2 days'),
    ('10000000-0000-4000-8000-000000000002', 'Hollow Knight', 'dupe', 'Unknown', 'Unknown', '', 'Platformer', '{PC}', now() - interval '1 day');
  insert into public.reviews (game_id, user_name, rating, title, content,
    gameplay_rating, graphics_rating, story_rating, sound_rating, value_rating)
  values ('10000000-0000-4000-8000-000000000001', 'guest', 9, 'Ok', 'Short', 9, 9, 9, 9, 9);
`;

let db: PGlite;

beforeAll(async () => {
  db = await createDatabase({ seedBefore: { migration: '20261126120000', sql: legacySeed } });
});

const test = (name: string, fn: () => Promise<void>) => it(name, () => isolated(db, fn));

describe('existing data', () => {
  test('gives every game a unique slug and keeps the older game on the plain one', async () => {
    const { rows } = await run<{ id: string; slug: string }>(
      db, anon, `select id, slug from public.games order by created_at`
    );
    expect(rows[0].slug).toBe('hollow-knight');
    expect(rows[1].slug).toMatch(/^hollow-knight-[0-9a-f]{6}$/);
  });

  test('keeps anonymous reviews readable and counted', async () => {
    const { rows } = await run<{ review_count: number; avg_rating: string }>(
      db, anon,
      `select review_count, avg_rating from public.games_with_stats where slug = 'hollow-knight'`
    );
    expect(rows[0].review_count).toBe(1);
    expect(Number(rows[0].avg_rating)).toBe(9);
  });
});

describe('profiles', () => {
  test('sign-up creates a profile with the requested username', async () => {
    const id = await signUp(db, 'Night_Owl');
    const { rows } = await run<{ username: string; role: string }>(
      db, anon, `select username, role from public.profiles where id = $1`, [id]
    );
    expect(rows[0]).toEqual({ username: 'night_owl', role: 'user' });
  });

  test('falls back to a generated name when the username is invalid or taken', async () => {
    await signUp(db, 'taken_name');
    const invalid = await signUp(db, 'no spaces!');
    const taken = await signUp(db, 'taken_name');
    const { rows } = await run<{ id: string; username: string }>(
      db, anon, `select id, username from public.profiles where id in ($1, $2)`, [invalid, taken]
    );
    for (const row of rows) expect(row.username).toMatch(/^player_[0-9a-f]{8}$/);
  });

  test('users can change their own taste and platforms', async () => {
    const id = await signUp(db, 'tastemaker');
    const result = await run(
      db, user(id),
      `update public.profiles set taste_story = 10, platforms = '{PC,"Nintendo Switch"}' where id = $1`, [id]
    );
    expect(result.affectedRows).toBe(1);
  });

  test("users can't make themselves admin", async () => {
    const id = await signUp(db);
    const error = await fails(db, user(id), `update public.profiles set role = 'admin' where id = $1`, [id]);
    expect(error.code).toBe('42501'); // insufficient_privilege
  });

  test("users can't edit someone else's profile", async () => {
    const me = await signUp(db);
    const other = await signUp(db, 'victim');
    const result = await run(db, user(me), `update public.profiles set username = 'pwned' where id = $1`, [other]);
    expect(result.affectedRows).toBe(0);
  });

  test('taste weights must not all be zero', async () => {
    const id = await signUp(db);
    const error = await fails(
      db, user(id),
      `update public.profiles set taste_gameplay = 0, taste_graphics = 0, taste_story = 0,
         taste_sound = 0, taste_value = 0 where id = $1`, [id]
    );
    expect(error.code).toBe('23514'); // check_violation
  });
});

describe('games', () => {
  test('anyone can browse games with their stats', async () => {
    const { rows } = await run(db, anon, `select * from public.games_with_stats`);
    expect(rows.length).toBeGreaterThan(0);
  });

  test("anonymous visitors can't add games", async () => {
    const error = await fails(
      db, anon,
      `insert into public.games (title, description, developer, publisher, image_url, genre)
       values ('Spam', 'x', 'x', 'x', '', 'x')`
    );
    expect(error.code).toBe('42501');
  });

  test("signed-in users who aren't admins can't add games directly", async () => {
    const id = await signUp(db);
    const error = await fails(
      db, user(id),
      `insert into public.games (title, description, developer, publisher, image_url, genre)
       values ('Spam', 'x', 'x', 'x', '', 'x')`
    );
    expect(error.message).toMatch(/row-level security/);
  });

  test('admins can add games, and each gets a slug', async () => {
    const id = await signUp(db);
    await makeAdmin(db, id);
    const { rows } = await run<{ slug: string }>(
      db, user(id),
      `insert into public.games (title, description, developer, publisher, image_url, genre)
       values ('Baldur''s Gate 3', 'x', 'Larian', 'Larian', '', 'RPG') returning slug`
    );
    expect(rows[0].slug).toBe('baldur-s-gate-3');
  });

  test('rejects image URLs that are not https', async () => {
    const id = await signUp(db);
    await makeAdmin(db, id);
    const error = await fails(
      db, user(id),
      `insert into public.games (title, description, developer, publisher, image_url, genre)
       values ('Bad', 'x', 'x', 'x', 'javascript:alert(1)', 'x')`
    );
    expect(error.code).toBe('23514');
  });
});

describe('reviews', () => {
  test("anonymous visitors can't post reviews any more", async () => {
    const game = await addGame(db, 'Celeste');
    const error = await fails(
      db, anon,
      `insert into public.reviews (game_id, user_name, title, content, rating,
         gameplay_rating, graphics_rating, story_rating, sound_rating, value_rating)
       values ($1, 'anon', 'Hi', 'Hi', 5, 5, 5, 5, 5, 5)`, [game.id]
    );
    expect(error.code).toBe('42501');
  });

  test('a signed-in user posts a review under their own username', async () => {
    const id = await signUp(db, 'reviewer');
    const game = await addGame(db, 'Hades');
    const insert = reviewInsert(game.id, id);
    const { rows } = await run<{ user_name: string }>(db, user(id), insert.sql, insert.params);
    expect(rows[0].user_name).toBe('reviewer');
  });

  test("the client can't choose the display name", async () => {
    const id = await signUp(db);
    const game = await addGame(db, 'Outer Wilds');
    const error = await fails(
      db, user(id),
      `insert into public.reviews (game_id, user_id, user_name, title, content, rating,
         gameplay_rating, graphics_rating, story_rating, sound_rating, value_rating)
       values ($1, $2, 'someone_else', 'Hi there', '', 5, 5, 5, 5, 5, 5)`, [game.id, id]
    );
    expect(error.code).toBe('42501');
  });

  test("users can't post a review as someone else", async () => {
    const me = await signUp(db);
    const other = await signUp(db);
    const game = await addGame(db, 'Inside');
    const insert = reviewInsert(game.id, other);
    const error = await fails(db, user(me), insert.sql, insert.params);
    expect(error.message).toMatch(/row-level security/);
  });

  test('one review per game per user', async () => {
    const id = await signUp(db);
    const game = await addGame(db, 'Tunic');
    const insert = reviewInsert(game.id, id);
    await run(db, user(id), insert.sql, insert.params);
    const error = await fails(db, user(id), insert.sql, insert.params);
    expect(error.code).toBe('23505'); // unique_violation
  });

  test('users can edit their own review, and the edit is timestamped', async () => {
    const id = await signUp(db);
    const game = await addGame(db, 'Hollow Knight: Silksong');
    const insert = reviewInsert(game.id, id);
    const { rows } = await run<{ id: string }>(db, user(id), insert.sql, insert.params);
    const updated = await run<{ rating: number; updated_at: string | null }>(
      db, user(id), `update public.reviews set rating = 10 where id = $1 returning rating, updated_at`, [rows[0].id]
    );
    expect(updated.rows[0].rating).toBe(10);
    expect(updated.rows[0].updated_at).not.toBeNull();
  });

  test("users can't move their review to another game", async () => {
    const id = await signUp(db);
    const game = await addGame(db, 'Cuphead');
    const other = await addGame(db, 'Dead Cells');
    const insert = reviewInsert(game.id, id);
    const { rows } = await run<{ id: string }>(db, user(id), insert.sql, insert.params);
    const error = await fails(db, user(id), `update public.reviews set game_id = $1 where id = $2`, [other.id, rows[0].id]);
    expect(error.code).toBe('42501');
  });

  test("users can't edit or delete other people's reviews", async () => {
    const author = await signUp(db);
    const stranger = await signUp(db);
    const game = await addGame(db, 'Stardew Valley');
    const insert = reviewInsert(game.id, author);
    const { rows } = await run<{ id: string }>(db, user(author), insert.sql, insert.params);

    const edit = await run(db, user(stranger), `update public.reviews set rating = 1 where id = $1`, [rows[0].id]);
    const remove = await run(db, user(stranger), `delete from public.reviews where id = $1`, [rows[0].id]);
    expect(edit.affectedRows).toBe(0);
    expect(remove.affectedRows).toBe(0);
  });

  test('admins can delete any review', async () => {
    const author = await signUp(db);
    const admin = await signUp(db);
    await makeAdmin(db, admin);
    const game = await addGame(db, 'Terraria');
    const insert = reviewInsert(game.id, author);
    const { rows } = await run<{ id: string }>(db, user(author), insert.sql, insert.params);
    const result = await run(db, user(admin), `delete from public.reviews where id = $1`, [rows[0].id]);
    expect(result.affectedRows).toBe(1);
  });

  test('rate limits a user to 5 reviews every 10 minutes', async () => {
    const id = await signUp(db);
    for (let i = 0; i < 5; i++) {
      const game = await addGame(db, `Rate limit game ${i}`);
      const insert = reviewInsert(game.id, id);
      await run(db, user(id), insert.sql, insert.params);
    }
    const sixth = await addGame(db, 'Rate limit game 6');
    const insert = reviewInsert(sixth.id, id);
    const error = await fails(db, user(id), insert.sql, insert.params);
    expect(error.code).toBe('PT429');
  });

  test('rejects titles that are too long', async () => {
    const id = await signUp(db);
    const game = await addGame(db, 'Long title game');
    const insert = reviewInsert(game.id, id, 8, 'x'.repeat(81));
    const error = await fails(db, user(id), insert.sql, insert.params);
    expect(error.code).toBe('23514');
  });
});

describe('games_with_stats', () => {
  test('computes count, average and spread in SQL', async () => {
    const game = await addGame(db, 'Divisive Game');
    for (const rating of [2, 10, 6]) {
      const id = await signUp(db);
      const insert = reviewInsert(game.id, id, rating);
      await run(db, user(id), insert.sql, insert.params);
    }
    const { rows } = await run<{ review_count: number; avg_rating: string; rating_stddev: string }>(
      db, anon, `select review_count, avg_rating, rating_stddev from public.games_with_stats where id = $1`, [game.id]
    );
    expect(rows[0].review_count).toBe(3);
    expect(Number(rows[0].avg_rating)).toBe(6);
    expect(Number(rows[0].rating_stddev)).toBe(4);
  });
});

describe('squads', () => {
  async function squadOf(owner: string, name = 'Friday Crew') {
    const { rows } = await run<{ id: string; invite_code: string }>(
      db, user(owner), `select id, invite_code from public.create_squad($1)`, [name]
    );
    return rows[0];
  }

  test("anonymous visitors can't create squads", async () => {
    const error = await fails(db, anon, `select public.create_squad('Nope')`);
    expect(error.code).toBe('42501');
  });

  test('creating a squad makes you its first member', async () => {
    const owner = await signUp(db);
    const squad = await squadOf(owner);
    expect(squad.invite_code).toMatch(/^[0-9a-f]{12}$/);
    const { rows } = await run(db, user(owner), `select user_id from public.squad_members where squad_id = $1`, [squad.id]);
    expect(rows).toEqual([{ user_id: owner }]);
  });

  test("squads, members and votes are hidden from people who aren't in them", async () => {
    const owner = await signUp(db);
    const outsider = await signUp(db);
    const squad = await squadOf(owner);
    for (const table of ['squads', 'squad_members', 'squad_votes']) {
      const column = table === 'squads' ? 'id' : 'squad_id';
      const { rows } = await run(db, user(outsider), `select * from public.${table} where ${column} = $1`, [squad.id]);
      expect(rows, table).toHaveLength(0);
    }
    const { rows } = await run(db, anon, `select * from public.squads`).catch((e) => ({ rows: [e.code] }));
    expect(rows).toEqual(['42501']);
  });

  test('an invite link shows only the squad name and size before joining', async () => {
    const owner = await signUp(db);
    const squad = await squadOf(owner, 'Couch Co-op');
    const { rows } = await run(db, anon, `select * from public.squad_preview($1)`, [squad.invite_code]);
    expect(rows).toEqual([{ name: 'Couch Co-op', member_count: 1 }]);
    const missing = await run(db, anon, `select * from public.squad_preview('000000000000')`);
    expect(missing.rows).toHaveLength(0);
  });

  test('friends join with the invite code and then see the squad', async () => {
    const owner = await signUp(db);
    const friend = await signUp(db);
    const squad = await squadOf(owner);
    await run(db, user(friend), `select public.join_squad($1)`, [squad.invite_code.toUpperCase()]);
    const { rows } = await run(db, user(friend), `select user_id from public.squad_members where squad_id = $1`, [squad.id]);
    expect(rows).toHaveLength(2);
  });

  test('a wrong invite code is rejected', async () => {
    const friend = await signUp(db);
    const error = await fails(db, user(friend), `select public.join_squad('ffffffffffff')`);
    expect(error.code).toBe('PT404');
  });

  test('members vote; outsiders and vote-forging are blocked', async () => {
    const owner = await signUp(db);
    const friend = await signUp(db);
    const outsider = await signUp(db);
    const squad = await squadOf(owner);
    const game = await addGame(db, 'It Takes Two');
    await run(db, user(friend), `select public.join_squad($1)`, [squad.invite_code]);

    await run(db, user(friend), `insert into public.squad_votes (squad_id, game_id) values ($1, $2)`, [squad.id, game.id]);
    const outsiderVote = await fails(
      db, user(outsider), `insert into public.squad_votes (squad_id, game_id) values ($1, $2)`, [squad.id, game.id]
    );
    expect(outsiderVote.message).toMatch(/row-level security/);
    const forged = await fails(
      db, user(friend),
      `insert into public.squad_votes (squad_id, game_id, user_id) values ($1, $2, $3)`, [squad.id, game.id, owner]
    );
    expect(forged.code).toBe('42501');
  });

  test("leaving a squad removes your votes; the owner can't leave", async () => {
    const owner = await signUp(db);
    const friend = await signUp(db);
    const squad = await squadOf(owner);
    const game = await addGame(db, 'Overcooked');
    await run(db, user(friend), `select public.join_squad($1)`, [squad.invite_code]);
    await run(db, user(friend), `insert into public.squad_votes (squad_id, game_id) values ($1, $2)`, [squad.id, game.id]);

    const ownerLeaves = await run(db, user(owner), `delete from public.squad_members where squad_id = $1 and user_id = $2`, [squad.id, owner]);
    expect(ownerLeaves.affectedRows).toBe(0);

    await run(db, user(friend), `delete from public.squad_members where squad_id = $1 and user_id = $2`, [squad.id, friend]);
    const { rows } = await run(db, user(owner), `select * from public.squad_votes where squad_id = $1`, [squad.id]);
    expect(rows).toHaveLength(0);
  });

  test("members can't remove each other, but the owner can", async () => {
    const owner = await signUp(db);
    const a = await signUp(db);
    const b = await signUp(db);
    const squad = await squadOf(owner);
    for (const id of [a, b]) await run(db, user(id), `select public.join_squad($1)`, [squad.invite_code]);

    const kickByMember = await run(db, user(a), `delete from public.squad_members where squad_id = $1 and user_id = $2`, [squad.id, b]);
    expect(kickByMember.affectedRows).toBe(0);
    const kickByOwner = await run(db, user(owner), `delete from public.squad_members where squad_id = $1 and user_id = $2`, [squad.id, b]);
    expect(kickByOwner.affectedRows).toBe(1);
  });

  test('squads hold at most 16 members', async () => {
    const owner = await signUp(db);
    const squad = await squadOf(owner);
    for (let i = 0; i < 15; i++) {
      const id = await signUp(db);
      await run(db, user(id), `select public.join_squad($1)`, [squad.invite_code]);
    }
    const latecomer = await signUp(db);
    const error = await fails(db, user(latecomer), `select public.join_squad($1)`, [squad.invite_code]);
    expect(error.code).toBe('PT409');
  });

  test('only the owner can replace the invite code, and the old one stops working', async () => {
    const owner = await signUp(db);
    const member = await signUp(db);
    const latecomer = await signUp(db);
    const squad = await squadOf(owner);
    await run(db, user(member), `select public.join_squad($1)`, [squad.invite_code]);

    const denied = await fails(db, user(member), `select public.regenerate_invite_code($1)`, [squad.id]);
    expect(denied.code).toBe('PT403');

    await run(db, user(owner), `select public.regenerate_invite_code($1)`, [squad.id]);
    const error = await fails(db, user(latecomer), `select public.join_squad($1)`, [squad.invite_code]);
    expect(error.code).toBe('PT404');
  });

  test('a user can own at most 10 squads', async () => {
    const owner = await signUp(db);
    for (let i = 0; i < 10; i++) await squadOf(owner, `Squad ${i}`);
    const error = await fails(db, user(owner), `select public.create_squad('One too many')`);
    expect(error.code).toBe('PT429');
  });

  test('deleting a squad removes its members and votes', async () => {
    const owner = await signUp(db);
    const squad = await squadOf(owner);
    const game = await addGame(db, 'Portal 2');
    await run(db, user(owner), `insert into public.squad_votes (squad_id, game_id) values ($1, $2)`, [squad.id, game.id]);
    await run(db, user(owner), `delete from public.squads where id = $1`, [squad.id]);
    const { rows } = await run(db, superuser, `select count(*)::int as n from public.squad_votes where squad_id = $1`, [squad.id]);
    expect(rows[0]).toEqual({ n: 0 });
  });
});

describe('consume_rate_limit', () => {
  test('allows up to the limit in a window, then refuses', async () => {
    const id = await signUp(db);
    const call = () =>
      run<{ allowed: boolean }>(db, serviceRole, `select public.consume_rate_limit($1, 'rawg-search', 2, 3600) as allowed`, [id]);
    expect((await call()).rows[0].allowed).toBe(true);
    expect((await call()).rows[0].allowed).toBe(true);
    expect((await call()).rows[0].allowed).toBe(false);
  });

  test("players can't call it or read the counters", async () => {
    const id = await signUp(db);
    const call = await fails(db, user(id), `select public.consume_rate_limit($1, 'x', 100, 60)`, [id]);
    expect(call.code).toBe('42501');
    const read = await fails(db, user(id), `select * from public.rate_limit_hits`);
    expect(read.code).toBe('42501');
  });
});

describe('function privileges', () => {
  test("anonymous visitors can't call the policy helpers", async () => {
    expect((await fails(db, anon, `select public.is_admin()`)).code).toBe('42501');
    expect((await fails(db, anon, `select public.is_squad_member(gen_random_uuid())`)).code).toBe('42501');
  });

  test('signed-in users can still call them, so policies keep working', async () => {
    const id = await signUp(db);
    const { rows } = await run<{ admin: boolean; member: boolean }>(
      db, user(id),
      `select public.is_admin() as admin, public.is_squad_member(gen_random_uuid()) as member`
    );
    expect(rows[0]).toEqual({ admin: false, member: false });
  });

  // The triggers still fire for API roles: see "admins can add games, and each
  // gets a slug" and "a signed-in user posts a review under their own username".
  test('no API role can execute the trigger functions directly', async () => {
    const { rows } = await run<{ allowed: boolean }>(
      db, superuser,
      `select has_function_privilege(r.role, f.fn, 'execute') as allowed
       from unnest(array['public.reviews_before_write()', 'public.games_set_slug()']) as f(fn)
       cross join unnest(array['anon', 'authenticated']) as r(role)`
    );
    expect(rows).toHaveLength(4);
    expect(rows.every((row) => !row.allowed)).toBe(true);
  });

  test('the invite preview stays public', async () => {
    const { rows } = await run(db, anon, `select * from public.squad_preview('000000000000')`);
    expect(rows).toEqual([]);
  });
});
