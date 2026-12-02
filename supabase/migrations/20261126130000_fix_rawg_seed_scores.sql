/*
  # Fix games imported from RAWG before the score conversion

  The first RAWG import stored RAWG's 0–5 rating as-is in all five category
  scores (the app scores 0–10), and put the RAWG slug in the description.
  On 2026-11-26 all 100 imported games matched that pattern: identical
  category scores, all at or below 5, and a description that is just a slug.

  This doubles those scores and clears the slug descriptions. It only touches
  rows with that exact signature, so hand-added games and anything imported by
  the current script or the import-game function are left alone. (Run
  `node scripts/importRawgGames.mjs --backfill` afterwards to fill in real
  descriptions, developers and publishers from RAWG.)
*/

update public.games
set
  gameplay_score = gameplay_score * 2,
  graphics_score = graphics_score * 2,
  story_score    = story_score * 2,
  sound_score    = sound_score * 2,
  value_score    = value_score * 2
where rawg_id is not null
  and gameplay_score = graphics_score
  and graphics_score = story_score
  and story_score = sound_score
  and sound_score = value_score
  and gameplay_score <= 5
  and description ~ '^[a-z0-9-]+$';

update public.games
set description = ''
where rawg_id is not null
  and description ~ '^[a-z0-9-]+$';
