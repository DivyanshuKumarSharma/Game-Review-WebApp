-- A replica of the production schema as it was on 2026-11-26, before any
-- migration had been applied: hand-made tables, every column nullable,
-- timestamps without a time zone, RLS off, and (through the Supabase default
-- privileges in the stub) every privilege granted to anon.

create table public.games (
  id uuid primary key default gen_random_uuid(),
  title text,
  description text,
  developer text,
  publisher text,
  genre text,
  platform text[],
  image_url text,
  release_date date,
  gameplay_score numeric,
  graphics_score numeric,
  story_score numeric,
  sound_score numeric,
  value_score numeric,
  created_at timestamp default (now() at time zone 'utc'),
  rawg_id bigint unique
);

create table public.reviews (
  id uuid primary key default gen_random_uuid(),
  game_id uuid references public.games (id) on delete cascade,
  user_name text,
  title text,
  content text,
  rating numeric,
  created_at timestamp default (now() at time zone 'utc'),
  gameplay_rating numeric,
  graphics_rating numeric,
  story_rating numeric,
  sound_rating numeric,
  value_rating numeric
);

insert into public.games (id, title, description, developer, publisher, genre, platform, image_url,
                          release_date, gameplay_score, graphics_score, story_score, sound_score, value_score,
                          created_at, rawg_id)
values
  ('20000000-0000-4000-8000-000000000001', 'The Witcher 3: Wild Hunt', 'the-witcher-3-wild-hunt', 'Unknown', 'Unknown',
   'Action', '{PC,"PlayStation 5"}', 'https://media.rawg.io/w3.jpg', '2015-05-18', 9.32, 9.32, 9.32, 9.32, 9.32,
   '2026-03-28 08:00:00', 3328),
  ('20000000-0000-4000-8000-000000000002', 'Portal 2', 'portal-2', 'Unknown', 'Unknown',
   'Shooter', '{PC}', 'https://media.rawg.io/p2.jpg', '2011-04-18', 3.07, 3.07, 3.07, 3.07, 3.07,
   '2026-03-28 08:01:00', 4200),
  ('20000000-0000-4000-8000-000000000003', 'Added By Hand', 'Typed into the form', 'Me', 'Me',
   'Puzzle', '{PC}', 'https://example.test/x.jpg', '2020-01-01', 7, 7, 7, 7, 7,
   '2026-03-28 08:02:00', null);

insert into public.reviews (game_id, user_name, title, content, rating, created_at,
                            gameplay_rating, graphics_rating, story_rating, sound_rating, value_rating)
values ('20000000-0000-4000-8000-000000000001', 'early_tester', 'An all-time great', 'Long review text.', 9,
        '2026-03-28 08:46:00.271134', 10, 7, 8, 9, 9);
