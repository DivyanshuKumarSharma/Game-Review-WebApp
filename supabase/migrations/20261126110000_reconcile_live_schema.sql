/*
  # Reconcile the production schema with the migrations

  The production database was created by hand before the migration files
  existed, and it drifted from them. Checked on 2026-11-26:

  - Row-level security was OFF on games and reviews, and the anon role held
    every privilege (INSERT, UPDATE, DELETE, TRUNCATE). Anyone with the public
    key from the JS bundle could edit or wipe both tables.
  - created_at was `timestamp` (no time zone), written as UTC.
  - Every column was nullable, review ratings were unconstrained numerics, and
    the CHECK constraints and indexes from the first migration were missing.

  This migration makes a database in either state end up the same. On one
  built from the earlier migrations it changes nothing; on production it fixes
  the differences above. Row-level security and read policies are restored
  here; the next migration replaces the write policies and grants.
*/

-- Timestamps: existing values were written in UTC.
do $$
declare
  t text;
begin
  foreach t in array array['games', 'reviews'] loop
    if (select data_type from information_schema.columns
        where table_schema = 'public' and table_name = t and column_name = 'created_at')
       = 'timestamp without time zone' then
      execute format(
        'alter table public.%I alter column created_at type timestamptz using created_at at time zone ''utc''', t
      );
    end if;
    execute format('alter table public.%I alter column created_at set default now()', t);
  end loop;
end;
$$;

-- Review ratings are whole numbers from 1 to 10.
do $$
declare
  c text;
begin
  foreach c in array array['rating', 'gameplay_rating', 'graphics_rating', 'story_rating', 'sound_rating', 'value_rating'] loop
    if (select data_type from information_schema.columns
        where table_schema = 'public' and table_name = 'reviews' and column_name = c) <> 'integer' then
      execute format('alter table public.reviews alter column %I type integer using round(%I)::integer', c, c);
    end if;
    if not exists (select 1 from pg_constraint
                   where conrelid = 'public.reviews'::regclass and conname = 'reviews_' || c || '_check') then
      execute format('alter table public.reviews add constraint %I check (%I >= 1 and %I <= 10)',
                     'reviews_' || c || '_check', c, c);
    end if;
  end loop;
end;
$$;

alter table public.games alter column platform set default '{}';
alter table public.games
  alter column gameplay_score set default 0,
  alter column graphics_score set default 0,
  alter column story_score set default 0,
  alter column sound_score set default 0,
  alter column value_score set default 0;

alter table public.games
  alter column title set not null,
  alter column description set not null,
  alter column developer set not null,
  alter column publisher set not null,
  alter column genre set not null,
  alter column platform set not null,
  alter column image_url set not null,
  alter column gameplay_score set not null,
  alter column graphics_score set not null,
  alter column story_score set not null,
  alter column sound_score set not null,
  alter column value_score set not null,
  alter column created_at set not null;

alter table public.reviews
  alter column game_id set not null,
  alter column user_name set not null,
  alter column title set not null,
  alter column content set not null,
  alter column rating set not null,
  alter column gameplay_rating set not null,
  alter column graphics_rating set not null,
  alter column story_rating set not null,
  alter column sound_rating set not null,
  alter column value_rating set not null,
  alter column created_at set not null;

-- Production already had a unique constraint on rawg_id; the second migration
-- added an identical unique index. Keep one.
do $$
begin
  if exists (select 1 from pg_constraint where conrelid = 'public.games'::regclass and conname = 'games_rawg_id_key')
     and exists (select 1 from pg_indexes where schemaname = 'public' and indexname = 'idx_games_rawg_id') then
    drop index public.idx_games_rawg_id;
  end if;
end;
$$;

create index if not exists idx_reviews_game_id on public.reviews (game_id);
create index if not exists idx_games_genre on public.games (genre);
create index if not exists idx_games_created_at on public.games (created_at desc);

alter table public.games enable row level security;
alter table public.reviews enable row level security;

drop policy if exists "Games are viewable by everyone" on public.games;
create policy "Games are viewable by everyone"
  on public.games for select
  to anon, authenticated
  using (true);

drop policy if exists "Reviews are viewable by everyone" on public.reviews;
create policy "Reviews are viewable by everyone"
  on public.reviews for select
  to anon, authenticated
  using (true);

-- TRUNCATE ignores row-level security, so the API roles must never hold it.
revoke truncate, references, trigger on public.games, public.reviews from anon, authenticated;
