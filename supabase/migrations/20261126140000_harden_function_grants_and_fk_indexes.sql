/*
  # Tighten function privileges and index foreign keys

  Found by the Supabase security and performance advisors after the earlier
  migrations reached production on 2026-11-26.

  1. Supabase lets anon and authenticated execute every new function in the
     public schema, and PostgREST exposes each one at /rest/v1/rpc/<name>.
     These helpers aren't meant to be called directly:
     - is_admin() and is_squad_member() are only used by policies for signed-in
       users, so anon loses EXECUTE. authenticated keeps it, because Postgres
       checks it when a policy calls the function.
     - reviews_before_write() and games_set_slug() are trigger functions.
       Postgres checks EXECUTE on a trigger function when the trigger is
       created, not when it fires, so no API role needs it.
     squad_preview() stays callable by anon on purpose: the invite page shows
     the squad's name before the visitor signs in. create_squad(),
     join_squad() and regenerate_invite_code() are the app's RPCs for
     signed-in users and check auth.uid() themselves.

  2. Indexes for foreign keys that had none, so deleting a profile, game,
     squad or squad member doesn't scan the referencing tables.
*/

revoke execute on function public.is_admin() from public, anon;
revoke execute on function public.is_squad_member(uuid) from public, anon;
revoke execute on function public.reviews_before_write() from public, anon, authenticated;
revoke execute on function public.games_set_slug() from public, anon, authenticated;

create index if not exists idx_games_added_by on public.games (added_by);
create index if not exists idx_squads_owner on public.squads (owner_id);
create index if not exists idx_squad_votes_game on public.squad_votes (game_id);
create index if not exists idx_squad_votes_member on public.squad_votes (squad_id, user_id);
create index if not exists idx_squad_votes_user on public.squad_votes (user_id);
