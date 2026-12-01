/*
  # PlaySuggest 2.0: accounts, squads and server-side stats

  1. Profiles: one row per Supabase Auth user, created by a trigger on sign-up.
     Holds the public username, a role ('user' or 'admin'), the user's taste
     weights for the five review categories, and the platforms they own.
     Users can edit their own username, taste and platforms. They can't change
     their role: the column isn't granted to them.

  2. Reviews belong to accounts. New reviews must carry the author's own
     user_id, the username is copied from their profile by a trigger (the
     client can't set it), each user can review a game once and edit or delete
     only their own review. Admins can delete any review. Writes are rate
     limited in the database: 5 reviews per 10 minutes and 30 per day.
     Older anonymous reviews keep user_id NULL and show as guest reviews.

  3. Games get a URL slug and an added_by column. Only admins can add, edit or
     remove games directly; friends add games through the import-game Edge
     Function, which uses the service role.

  4. games_with_stats: averages, counts and rating spread computed in SQL, so
     pages no longer download every review to average them in the browser.

  5. Squads: friend groups that pick games together. Squads are private to
     their members. You create one with create_squad(), share its invite code,
     and friends join with join_squad(). Members vote on games for game night
     in squad_votes.

  6. A fixed-window rate limiter (consume_rate_limit) for the import-game Edge
     Function, so friends can add games from RAWG without draining the key.

  Grants: Supabase grants every privilege on new public tables to the anon and
  authenticated roles. This migration revokes them and grants back only what
  the app uses, so row-level security and column privileges both have to
  agree before a write goes through.
*/

-- ---------------------------------------------------------------------------
-- 1. Profiles
-- ---------------------------------------------------------------------------

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text not null unique
    constraint profiles_username_format check (username ~ '^[a-z0-9_]{3,20}$'),
  role text not null default 'user'
    constraint profiles_role_valid check (role in ('user', 'admin')),
  taste_gameplay smallint not null default 5 check (taste_gameplay between 0 and 10),
  taste_graphics smallint not null default 5 check (taste_graphics between 0 and 10),
  taste_story    smallint not null default 5 check (taste_story between 0 and 10),
  taste_sound    smallint not null default 5 check (taste_sound between 0 and 10),
  taste_value    smallint not null default 5 check (taste_value between 0 and 10),
  platforms text[] not null default '{}'
    constraint profiles_platforms_limit check (cardinality(platforms) <= 20),
  created_at timestamptz not null default now(),
  constraint profiles_taste_not_all_zero
    check (taste_gameplay + taste_graphics + taste_story + taste_sound + taste_value > 0)
);

alter table public.profiles enable row level security;

drop policy if exists "Profiles are viewable by everyone" on public.profiles;
create policy "Profiles are viewable by everyone"
  on public.profiles for select
  to anon, authenticated
  using (true);

drop policy if exists "Users can update their own profile" on public.profiles;
create policy "Users can update their own profile"
  on public.profiles for update
  to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to anon, authenticated;
grant update (username, taste_gameplay, taste_graphics, taste_story, taste_sound, taste_value, platforms)
  on public.profiles to authenticated;

-- Create a profile for every new auth user. The username comes from the
-- sign-up form (raw_user_meta_data.username) when it is valid and free;
-- otherwise the user gets player_<8 random hex chars> and can rename later.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  requested text := lower(coalesce(new.raw_user_meta_data ->> 'username', ''));
  candidate text;
begin
  for attempt in 1..6 loop
    if attempt = 1 then
      if requested !~ '^[a-z0-9_]{3,20}$' then
        continue;
      end if;
      candidate := requested;
    else
      candidate := 'player_' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8);
    end if;

    begin
      insert into public.profiles (id, username) values (new.id, candidate);
      return new;
    exception when unique_violation then
      -- Taken, possibly by a concurrent sign-up: try a generated name.
    end;
  end loop;

  raise exception 'Could not choose a username for the new account';
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Users who signed up before this migration get a profile too.
insert into public.profiles (id, username)
select id, 'player_' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)
from auth.users
on conflict (id) do nothing;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles where id = (select auth.uid()) and role = 'admin'
  );
$$;

-- ---------------------------------------------------------------------------
-- 2. Games: slugs, provenance, admin-only direct writes
-- ---------------------------------------------------------------------------

alter table public.games add column if not exists slug text;
alter table public.games add column if not exists added_by uuid references public.profiles (id) on delete set null;

create or replace function public.slugify(value text)
returns text
language sql
immutable
set search_path = ''
as $$
  select coalesce(
    nullif(trim(both '-' from left(regexp_replace(lower(value), '[^a-z0-9]+', '-', 'g'), 60)), ''),
    'game'
  );
$$;

-- Backfill: the first game with a given title keeps the plain slug; later
-- duplicates get a suffix from their id, so the unique index can't collide.
with ranked as (
  select
    id,
    public.slugify(title) as base,
    row_number() over (partition by public.slugify(title) order by created_at, id) as n
  from public.games
  where slug is null
)
update public.games g
set slug = case when r.n = 1 then r.base else r.base || '-' || substr(replace(g.id::text, '-', ''), 1, 6) end
from ranked r
where g.id = r.id;

create or replace function public.games_set_slug()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  base text;
begin
  if new.slug is null or new.slug = '' then
    base := public.slugify(new.title);
    if exists (select 1 from public.games where slug = base) then
      base := base || '-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 6);
    end if;
    new.slug := base;
  end if;
  return new;
end;
$$;

drop trigger if exists games_set_slug on public.games;
create trigger games_set_slug
  before insert on public.games
  for each row execute function public.games_set_slug();

alter table public.games alter column slug set not null;
create unique index if not exists idx_games_slug on public.games (slug);

-- NOT VALID: enforced for new and updated rows, without failing on older
-- imported rows that don't meet them.
alter table public.games
  drop constraint if exists games_title_length,
  drop constraint if exists games_description_length,
  drop constraint if exists games_image_url_https,
  drop constraint if exists games_scores_range;
alter table public.games
  add constraint games_title_length check (char_length(title) between 1 and 120) not valid,
  add constraint games_description_length check (char_length(description) <= 5000) not valid,
  add constraint games_image_url_https check (image_url = '' or image_url ~ '^https://') not valid,
  add constraint games_scores_range check (
    gameplay_score between 0 and 10 and graphics_score between 0 and 10 and
    story_score between 0 and 10 and sound_score between 0 and 10 and value_score between 0 and 10
  ) not valid;

drop policy if exists "Anyone can add games" on public.games;
drop policy if exists "Admins can add games" on public.games;
drop policy if exists "Admins can edit games" on public.games;
drop policy if exists "Admins can delete games" on public.games;

create policy "Admins can add games"
  on public.games for insert
  to authenticated
  with check ((select public.is_admin()));

create policy "Admins can edit games"
  on public.games for update
  to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

create policy "Admins can delete games"
  on public.games for delete
  to authenticated
  using ((select public.is_admin()));

revoke all on public.games from anon, authenticated;
grant select on public.games to anon, authenticated;
grant insert, update, delete on public.games to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Reviews: owned by accounts, one per game, rate limited
-- ---------------------------------------------------------------------------

alter table public.reviews add column if not exists user_id uuid references public.profiles (id) on delete cascade;
alter table public.reviews add column if not exists updated_at timestamptz;

-- NULLs are distinct, so legacy anonymous reviews (user_id NULL) don't conflict.
alter table public.reviews drop constraint if exists reviews_one_per_user_per_game;
alter table public.reviews add constraint reviews_one_per_user_per_game unique (game_id, user_id);
create index if not exists idx_reviews_user_id on public.reviews (user_id, created_at desc);

alter table public.reviews
  drop constraint if exists reviews_title_length,
  drop constraint if exists reviews_content_length;
alter table public.reviews
  add constraint reviews_title_length check (char_length(title) between 2 and 80) not valid,
  add constraint reviews_content_length check (char_length(content) <= 4000) not valid;

create or replace function public.reviews_before_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  last_ten_minutes integer;
  last_day integer;
begin
  if tg_op = 'INSERT' then
    if new.user_id is not null then
      -- Serialise one user's inserts so two parallel requests can't both pass the count.
      perform pg_advisory_xact_lock(hashtextextended('reviews:' || new.user_id::text, 0));

      select
        count(*) filter (where created_at > now() - interval '10 minutes'),
        count(*) filter (where created_at > now() - interval '1 day')
      into last_ten_minutes, last_day
      from public.reviews
      where user_id = new.user_id;

      if last_ten_minutes >= 5 or last_day >= 30 then
        -- PostgREST turns SQLSTATE PTxyz into HTTP status xyz.
        raise exception 'Too many reviews. Try again in a few minutes.'
          using errcode = 'PT429', hint = 'rate_limited';
      end if;
    end if;
    new.created_at := now();
    new.updated_at := null;
  else
    new.created_at := old.created_at;
    new.updated_at := now();
  end if;

  if new.user_id is not null then
    select username into new.user_name from public.profiles where id = new.user_id;
  end if;

  return new;
end;
$$;

drop trigger if exists reviews_before_write on public.reviews;
create trigger reviews_before_write
  before insert or update on public.reviews
  for each row execute function public.reviews_before_write();

drop policy if exists "Anyone can insert reviews" on public.reviews;
drop policy if exists "Users can post their own reviews" on public.reviews;
drop policy if exists "Users can edit their own reviews" on public.reviews;
drop policy if exists "Users and admins can delete reviews" on public.reviews;

create policy "Users can post their own reviews"
  on public.reviews for insert
  to authenticated
  with check (user_id = (select auth.uid()));

create policy "Users can edit their own reviews"
  on public.reviews for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "Users and admins can delete reviews"
  on public.reviews for delete
  to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

revoke all on public.reviews from anon, authenticated;
grant select on public.reviews to anon, authenticated;
grant insert (game_id, user_id, title, content, rating,
              gameplay_rating, graphics_rating, story_rating, sound_rating, value_rating)
  on public.reviews to authenticated;
grant update (title, content, rating,
              gameplay_rating, graphics_rating, story_rating, sound_rating, value_rating)
  on public.reviews to authenticated;
grant delete on public.reviews to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Ratings computed in SQL
-- ---------------------------------------------------------------------------

drop view if exists public.games_with_stats;
create view public.games_with_stats
with (security_invoker = true)
as
select
  g.id,
  g.slug,
  g.title,
  g.description,
  g.release_date,
  g.developer,
  g.publisher,
  g.image_url,
  g.genre,
  g.platform,
  g.gameplay_score,
  g.graphics_score,
  g.story_score,
  g.sound_score,
  g.value_score,
  g.rawg_id,
  g.created_at,
  coalesce(s.review_count, 0)::integer as review_count,
  s.avg_rating,
  s.rating_stddev,
  s.avg_gameplay,
  s.avg_graphics,
  s.avg_story,
  s.avg_sound,
  s.avg_value
from public.games g
left join (
  select
    game_id,
    count(*) as review_count,
    round(avg(rating), 2) as avg_rating,
    round(coalesce(stddev_samp(rating), 0), 2) as rating_stddev,
    round(avg(gameplay_rating), 2) as avg_gameplay,
    round(avg(graphics_rating), 2) as avg_graphics,
    round(avg(story_rating), 2) as avg_story,
    round(avg(sound_rating), 2) as avg_sound,
    round(avg(value_rating), 2) as avg_value
  from public.reviews
  group by game_id
) s on s.game_id = g.id;

revoke all on public.games_with_stats from anon, authenticated;
grant select on public.games_with_stats to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 5. Squads, members and game-night votes
-- ---------------------------------------------------------------------------

create table if not exists public.squads (
  id uuid primary key default gen_random_uuid(),
  name text not null constraint squads_name_length check (char_length(btrim(name)) between 2 and 40),
  -- 48 random bits from gen_random_uuid() (the first 12 hex digits of a v4 UUID are all random).
  invite_code text not null unique default substr(replace(gen_random_uuid()::text, '-', ''), 1, 12),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.squad_members (
  squad_id uuid not null references public.squads (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (squad_id, user_id)
);
create index if not exists idx_squad_members_user on public.squad_members (user_id);

create table if not exists public.squad_votes (
  squad_id uuid not null references public.squads (id) on delete cascade,
  game_id uuid not null references public.games (id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (squad_id, game_id, user_id),
  foreign key (squad_id, user_id) references public.squad_members (squad_id, user_id) on delete cascade
);

alter table public.squads enable row level security;
alter table public.squad_members enable row level security;
alter table public.squad_votes enable row level security;

-- SECURITY DEFINER so policies on squad_members can call it without recursing.
create or replace function public.is_squad_member(target_squad uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.squad_members
    where squad_id = target_squad and user_id = (select auth.uid())
  );
$$;

drop policy if exists "Members can view their squads" on public.squads;
drop policy if exists "Owners can rename their squads" on public.squads;
drop policy if exists "Owners can delete their squads" on public.squads;
create policy "Members can view their squads"
  on public.squads for select to authenticated
  using ((select public.is_squad_member(id)));
create policy "Owners can rename their squads"
  on public.squads for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));
create policy "Owners can delete their squads"
  on public.squads for delete to authenticated
  using (owner_id = (select auth.uid()));

drop policy if exists "Members can view squad members" on public.squad_members;
drop policy if exists "Members can leave and owners can remove" on public.squad_members;
create policy "Members can view squad members"
  on public.squad_members for select to authenticated
  using ((select public.is_squad_member(squad_id)));
-- Members can leave; the owner can remove others but deletes the squad
-- instead of leaving it, so a squad never ends up without an owner.
create policy "Members can leave and owners can remove"
  on public.squad_members for delete to authenticated
  using (
    case
      when user_id = (select auth.uid()) then
        not exists (select 1 from public.squads s where s.id = squad_id and s.owner_id = (select auth.uid()))
      else
        exists (select 1 from public.squads s where s.id = squad_id and s.owner_id = (select auth.uid()))
    end
  );

drop policy if exists "Members can view squad votes" on public.squad_votes;
drop policy if exists "Members can vote" on public.squad_votes;
drop policy if exists "Members can take back votes and owners can reset" on public.squad_votes;
create policy "Members can view squad votes"
  on public.squad_votes for select to authenticated
  using ((select public.is_squad_member(squad_id)));
create policy "Members can vote"
  on public.squad_votes for insert to authenticated
  with check (user_id = (select auth.uid()) and (select public.is_squad_member(squad_id)));
create policy "Members can take back votes and owners can reset"
  on public.squad_votes for delete to authenticated
  using (
    user_id = (select auth.uid())
    or exists (select 1 from public.squads s where s.id = squad_id and s.owner_id = (select auth.uid()))
  );

revoke all on public.squads, public.squad_members, public.squad_votes from anon, authenticated;
grant select, delete on public.squads to authenticated;
grant update (name) on public.squads to authenticated;
grant select, delete on public.squad_members to authenticated;
grant select, delete on public.squad_votes to authenticated;
grant insert (squad_id, game_id) on public.squad_votes to authenticated;

-- Create a squad and join it as its owner. At most 10 owned squads per user.
create or replace function public.create_squad(squad_name text)
returns public.squads
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  created public.squads;
begin
  if me is null then
    raise exception 'Sign in to create a squad' using errcode = 'PT401';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('squads:' || me::text, 0));
  if (select count(*) from public.squads where owner_id = me) >= 10 then
    raise exception 'You can own at most 10 squads' using errcode = 'PT429', hint = 'rate_limited';
  end if;

  insert into public.squads (name, owner_id) values (btrim(squad_name), me) returning * into created;
  insert into public.squad_members (squad_id, user_id) values (created.id, me);
  return created;
end;
$$;

-- Join with an invite code. Squads hold at most 16 members.
create or replace function public.join_squad(code text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  target uuid;
begin
  if me is null then
    raise exception 'Sign in to join a squad' using errcode = 'PT401';
  end if;

  select id into target from public.squads where invite_code = lower(btrim(code));
  if target is null then
    raise exception 'That invite link is not valid' using errcode = 'PT404';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('squad-members:' || target::text, 0));
  if exists (select 1 from public.squad_members where squad_id = target and user_id = me) then
    return target;
  end if;
  if (select count(*) from public.squad_members where squad_id = target) >= 16 then
    raise exception 'This squad is full' using errcode = 'PT409';
  end if;

  insert into public.squad_members (squad_id, user_id) values (target, me);
  return target;
end;
$$;

-- What an invite link shows before you join: the squad name and member count only.
create or replace function public.squad_preview(code text)
returns table (name text, member_count integer)
language sql
stable
security definer
set search_path = ''
as $$
  select s.name, (select count(*)::integer from public.squad_members m where m.squad_id = s.id)
  from public.squads s
  where s.invite_code = lower(btrim(code));
$$;

-- Owners can replace a leaked invite code.
create or replace function public.regenerate_invite_code(target_squad uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  fresh text := substr(replace(gen_random_uuid()::text, '-', ''), 1, 12);
begin
  update public.squads set invite_code = fresh
  where id = target_squad and owner_id = (select auth.uid());
  if not found then
    raise exception 'Only the squad owner can do that' using errcode = 'PT403';
  end if;
  return fresh;
end;
$$;

-- Function privileges: nothing here is callable by anon except the invite preview.
revoke execute on function public.create_squad(text) from public, anon;
revoke execute on function public.join_squad(text) from public, anon;
revoke execute on function public.regenerate_invite_code(uuid) from public, anon;
grant execute on function public.create_squad(text) to authenticated;
grant execute on function public.join_squad(text) to authenticated;
grant execute on function public.regenerate_invite_code(uuid) to authenticated;
grant execute on function public.squad_preview(text) to anon, authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;

-- squad_votes is deliberately not added to the supabase_realtime publication:
-- Realtime doesn't apply RLS to DELETE events, so other users could see the
-- keys of withdrawn votes. The app sends a data-free broadcast ping instead
-- and members refetch through the API.

-- ---------------------------------------------------------------------------
-- 6. Rate limiter for Edge Functions
-- ---------------------------------------------------------------------------

-- Fixed-window counters: one row per user, bucket and window. The upsert is a
-- single atomic statement, so parallel requests can't both slip under the
-- limit. Only the service role (Edge Functions) can use it.
create table if not exists public.rate_limit_hits (
  user_id uuid not null references public.profiles (id) on delete cascade,
  bucket text not null,
  window_start timestamptz not null,
  hits integer not null default 0,
  primary key (user_id, bucket, window_start)
);

alter table public.rate_limit_hits enable row level security;
revoke all on public.rate_limit_hits from anon, authenticated;

create or replace function public.consume_rate_limit(
  p_user uuid,
  p_bucket text,
  p_limit integer,
  p_window_seconds integer
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  window_begin timestamptz :=
    to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  used integer;
begin
  insert into public.rate_limit_hits as h (user_id, bucket, window_start, hits)
  values (p_user, p_bucket, window_begin, 1)
  on conflict (user_id, bucket, window_start) do update set hits = h.hits + 1
  returning hits into used;

  -- Tidy this user's expired windows while we're here.
  delete from public.rate_limit_hits
  where user_id = p_user and bucket = p_bucket and window_start < window_begin - interval '1 day';

  return used <= p_limit;
end;
$$;

revoke execute on function public.consume_rate_limit(uuid, text, integer, integer) from public, anon, authenticated;
grant execute on function public.consume_rate_limit(uuid, text, integer, integer) to service_role;
