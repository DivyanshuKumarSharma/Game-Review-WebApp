# Threat model

PlaySuggest is a public web app where friends review games and pick what to play together. This document lists what's worth protecting, who might attack it, how, and what stops them. It follows STRIDE (Spoofing, Tampering, Repudiation, Information disclosure, Denial of service, Elevation of privilege).

Last reviewed: 2026-11-26.

## System

- **Browser:** a React single-page app served from Vercel's CDN. It holds the Supabase *publishable (anon) key*, which is public by design, and, once signed in, the user's short-lived JWT.
- **Supabase:** Postgres behind PostgREST, Supabase Auth (email and password), Realtime (broadcast channel only) and one Edge Function, `import-game`.
- **RAWG:** third-party game database, called only from the Edge Function and the local import script.

### Trust boundaries

1. Browser ↔ Supabase API: everything from the browser is untrusted. The anon key identifies the project, not the user.
2. Edge Function ↔ Postgres: the function holds the service role key, which bypasses RLS. It acts only on behalf of a verified user and only through narrow code paths.
3. Edge Function ↔ RAWG: responses are untrusted input and are validated and clipped before storage.

## Assets

| Asset | Why it matters |
|---|---|
| Account credentials and sessions | Taking over an account lets an attacker post as someone. |
| Email addresses | Personal data. Never exposed through the API: profiles hold only a username. |
| Reviews and ratings | The integrity of every ranking depends on them. |
| Squad membership, invite codes, votes | Private to each friend group. |
| The RAWG API key and service role key | Quota abuse; the service role key bypasses all RLS. |
| Availability and cost | A free-tier project; abuse could exhaust quotas. |

## Threats and mitigations

| # | STRIDE | Threat | Mitigation | Verified by |
|---|---|---|---|---|
| 1 | Tampering | Anyone calls the API with the public key and edits or deletes games and reviews. **This was possible in production before this release** (see finding below). | RLS on every table; `revoke all` from `anon` and `authenticated` followed by explicit grants; no write policies for `anon`. | `tests/db/policies.test.ts`, `tests/db/production-upgrade.test.ts`, deployed smoke tests |
| 2 | Spoofing | A user posts a review under someone else's name. | Insert policy requires `user_id = auth.uid()`; `user_name` isn't granted to clients and is set by a trigger from the author's profile. | policies tests "can't post as someone else", "can't choose the display name" |
| 3 | Elevation of privilege | A user makes themselves admin. | `role` is excluded from the column-level `UPDATE` grant on `profiles`, so even the user's own row can't change it. Admin checks run in a `SECURITY DEFINER` function with a fixed `search_path`. | "users can't make themselves admin" |
| 4 | Tampering | A user edits or deletes another user's review, or moves their review to another game. | Update and delete policies are scoped to `user_id = auth.uid()` (admins may delete); `game_id` and `user_id` aren't in the update grant. | "can't edit or delete other people's reviews", "can't move their review" |
| 5 | Information disclosure | Someone reads another group's squad, members or votes. | Select policies use `is_squad_member()`. Joining needs the 48-bit random invite code; the pre-join preview reveals only the name and member count. | squads tests, E2E "squads are private" |
| 6 | Information disclosure | Realtime leaks private rows. Supabase's `postgres_changes` doesn't apply RLS to DELETE events. | `squad_votes` isn't published to Realtime. Clients send an empty "votes-changed" broadcast and refetch through RLS. | Design (see `subscribeToVotes` in `src/lib/api.ts`) |
| 7 | Tampering | A member forges votes for others or votes in a squad they're not in. | Insert grant excludes `user_id` (defaults to `auth.uid()`); policy requires membership; a composite foreign key removes votes when a member leaves. | "members vote; outsiders and vote-forging are blocked" |
| 8 | Denial of service | Review spam, squad spam, or draining the RAWG quota. | Postgres-enforced limits: 5 reviews per 10 minutes and 30 a day (HTTP 429), one review per game, 10 owned squads, 16 members per squad; `consume_rate_limit()` fixed-window limiter for RAWG search (60/hour) and import (20/day). Advisory locks stop parallel requests slipping past counts. Supabase Auth has its own sign-in and sign-up limits. | rate limit tests in `policies.test.ts` |
| 9 | Tampering / XSS | Stored XSS through reviews, usernames or game data. | React escapes all text; no `dangerouslySetInnerHTML`. Strict CSP (`script-src 'self'`, no inline scripts or styles, `object-src 'none'`, `base-uri 'self'`). Image URLs must be `https://` (schema constraint and validation), so `javascript:` URLs can't be stored. Usernames are restricted to `[a-z0-9_]`. | CSP E2E test, ZAP baseline, validation tests |
| 10 | Spoofing | Open redirect after sign-in (`/signin?next=//evil.example`). | `safeNext()` only allows same-site paths. | unit test and E2E "sign-in ignores redirects to other sites" |
| 11 | Tampering | Clickjacking. | `frame-ancestors 'none'` and `X-Frame-Options: DENY`. | E2E header test, ZAP rule 10020 set to FAIL |
| 12 | Information disclosure | Secrets in the repo or bundle. | Only `VITE_`-prefixed public values reach the browser; service role and RAWG keys live in Edge Function secrets and a git-ignored `.env`. gitleaks runs on every push. | `security.yml` |
| 13 | Tampering | Malicious data from RAWG (huge fields, `http:` images, odd dates). | `mapRawgDetail` clips lengths, keeps only `https:` images, validates dates; the schema's constraints back it up. | `rawg.test.ts` |
| 14 | Information disclosure | Error reports leak personal data to Sentry. | Sentry loads only with a DSN; cookies, headers, bodies and query strings are not collected; users are identified by id only. | `src/lib/monitoring.ts` |
| 15 | Tampering | Vulnerable dependencies. | Dependabot, `npm audit` for production dependencies, dependency review on PRs, CodeQL. | `security.yml` |

## Finding: production database was open (2026-11-26)

While preparing this release, a schema check against production showed that the database had been created by hand and never had the migrations applied:

- RLS was **disabled** on `games` and `reviews`;
- the `anon` role held `INSERT`, `UPDATE`, `DELETE` and `TRUNCATE` on both.

Anyone could have taken the public key from the JS bundle and changed or wiped all data. The data looked intact when checked (101 games, 1 review).

**Fix:** `20261126110000_reconcile_live_schema.sql` makes a database in either state converge: it enables RLS, restores read policies, revokes `TRUNCATE`, and fixes types, nullability and constraints. It is tested by replaying every migration over a replica of the production schema (`tests/db/production-2026-11-schema.sql`), so the upgrade is proven before it touches production.

**Rollout (2026-11-26):**

1. Checked that production still matched the replica: same columns, constraints and privileges, 101 games and 1 review.
2. Exported both tables through the public read API to a local, git-ignored backup.
3. Dry-ran all five migrations on production as one query that ends in a deliberate error, so Postgres rolled everything back. A probe table confirmed first that the SQL endpoint rolls back the whole query.
4. Applied the migrations one at a time, checked each against its repo file by MD5, and set the history versions to the repo's filenames so `supabase db push` sees them as applied.
5. Verified from outside with the public key: every insert, update and delete on games, reviews and profiles, reading squads or rate-limit counters, and calling `create_squad` or `consume_rate_limit` returned HTTP 401 (`42501`). Reads still work.
6. Ran the Supabase security and performance advisors. Their findings are covered below.

**Prevention:** migrations are now the only way to change the schema; the post-deploy workflow attempts anon-key writes against the real project after each deployment, built so it can't change data even if protection regresses.

### Advisor findings after the rollout

- **`SECURITY DEFINER` functions callable through the API (warning).** Two kinds:
  - **Intentional:** `squad_preview` (the invite page needs it before sign-in) and the signed-in RPCs `create_squad`, `join_squad` and `regenerate_invite_code`. Each one checks `auth.uid()` itself.
  - **Fixed by `20261126140000_harden_function_grants_and_fk_indexes.sql`:** the policy helpers `is_admin` and `is_squad_member` lose `EXECUTE` for `anon`, and the trigger functions lose it for every API role. Postgres checks `EXECUTE` on a trigger function only when the trigger is created. To confirm, a rolled-back transaction on production ran as `authenticated` without `EXECUTE`: an admin's new game still got its slug, and a review still took its author's username.
  - Still reported, as intended: `is_admin` and `is_squad_member` for `authenticated`, because the policies call them as the signed-in user.
- **RLS enabled with no policy on `rate_limit_hits` (info).** Intentional: only the service role and a `SECURITY DEFINER` function touch it.
- **Unindexed foreign keys (info).** Indexed by the same hardening migration.

The hardening migration went to production the same day and was checked the same way as the others: checksum, history version, and the advisors again. With the public key, `is_admin` and `is_squad_member` now return HTTP 401.

## Residual risks and next steps

- **Account security** relies on Supabase Auth defaults. Next: enable leaked-password protection and a minimum password strength in the Supabase dashboard, and consider OAuth sign-in.
- **Invite codes** are bearer tokens: anyone who sees a link can join until the owner makes a new one. Acceptable for friend groups; a join-approval step would close it.
- **Broadcast channel names** contain the squad id. Someone who learns a squad's id could send empty "votes-changed" pings, which only make members refetch. Private channels with Realtime authorization would remove this.
- **`img-src https:`** lets reviews' game covers load from any https host, which allows view-tracking pixels from game data added by admins or RAWG. Proxying images would close it at the cost of bandwidth.
