# PlaySuggest

**What are we playing tonight?** PlaySuggest is a game-night tool for you and your friends. Everyone rates the games they play, PlaySuggest learns what each person cares about, and then it picks games the whole squad will enjoy, on platforms you all own. Vote on the shortlist, or let it spin.

[![CI](https://github.com/DivyanshuKumarSharma/Game-Review-WebApp/actions/workflows/ci.yml/badge.svg)](https://github.com/DivyanshuKumarSharma/Game-Review-WebApp/actions/workflows/ci.yml)
[![Security](https://github.com/DivyanshuKumarSharma/Game-Review-WebApp/actions/workflows/security.yml/badge.svg)](https://github.com/DivyanshuKumarSharma/Game-Review-WebApp/actions/workflows/security.yml)

**Live:** [playsuggest.chaosgamelab.com](https://playsuggest.chaosgamelab.com)

**React 18 · TypeScript · Vite · Tailwind · Supabase (Postgres, Auth, RLS, Edge Functions, Realtime) · Vitest · PGlite · Playwright · GitHub Actions · OWASP ZAP · Lighthouse CI · Sentry**

![The squad board: group picks with each friend's predicted score, live votes and the spin](docs/screenshots/squad.png)

## What it does

| | |
|---|---|
| **Squads** | Make a group, share the invite link in your group chat. The squad board ranks games by how well they suit *everyone*: each friend's predicted score is shown, and if someone has already played a game, their real rating is used instead. Keep to games everyone can run, skip ones someone has played, vote, and spin. Votes update live. |
| **Taste Match** | Tell PlaySuggest how much you care about gameplay, graphics, story, sound and value, or let it learn that from your own reviews. Every game then gets a personal score, with the reasons ("Story is a strength (9.6), and it matters to you"). |
| **Reviews** | Five quick sliders and a headline. One review per game per account, editable. |
| **Versus** | Compare two games side by side on a shareable URL like `/versus/red-dead-redemption-2/doom-2016`, with a verdict based on your taste. |
| **Leaderboard** | Ranked by a Bayesian average, so one 10/10 review can't take first place. |
| **Add any game** | Search RAWG's 500,000+ games and add one in a click. The RAWG key stays on the server. |

<table>
  <tr>
    <td><img src="docs/screenshots/home.png" alt="Home page" /></td>
    <td><img src="docs/screenshots/for-you.png" alt="Taste Match picks" /></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/game.png" alt="Game page with radar and reasons" /></td>
    <td><img src="docs/screenshots/versus.png" alt="Versus mode" /></td>
  </tr>
</table>

## How the picks work

All of this lives in [`src/lib/scoring.ts`](src/lib/scoring.ts) as pure functions with unit tests.

- **A game's category scores** blend the community's average ratings with a seeded estimate (from RAWG, or set by an admin), counting the seed as two extra reviews: `(n × reviews + 2 × seed) / (n + 2)`. One enthusiastic review can't swing a game from 6 to 10.
- **Taste Match** is the weighted mean of those five scores, weighted by how much you care about each: `Σ wᶜ·sᶜ / Σ wᶜ`.
- **Learning your taste** from your reviews: for each category, the Pearson correlation between that category's ratings and your overall ratings, clipped at 0 and scaled to 0–10. If your overall score rises and falls with story, story matters to you. A category you always rate the same carries no signal and stays neutral.
- **Group picks** offer two strategies from group recommender research: *Best on average* (maximise the mean fit) and *Nobody hates it* ("least misery": maximise the unhappiest member's fit).
- **The spin** is a weighted draw, weight = (score − 5)², so a 9 is four times as likely as a 7. Once anyone votes, only voted games are in the draw.
- **The leaderboard** uses the IMDb-style weighted rating `v/(v+m)·R + m/(v+m)·C`, with m = 3 and C the site-wide average.
- **Taste overlap** between two players is the cosine similarity of their weight vectors.

## Architecture

```mermaid
flowchart LR
  subgraph Browser
    SPA["React SPA<br/>(Vercel CDN)"]
  end
  subgraph Supabase
    Auth["Auth<br/>(email + password)"]
    REST["PostgREST API"]
    PG[("Postgres<br/>RLS + column grants<br/>triggers, views, RPCs")]
    RT["Realtime<br/>(broadcast)"]
    EF["Edge Function<br/>import-game"]
  end
  RAWG["RAWG API"]
  Sentry["Sentry"]

  SPA -- "JWT" --> Auth
  SPA -- "anon key + JWT" --> REST --> PG
  SPA -- "votes-changed ping" --> RT
  SPA -- "search / import" --> EF
  EF -- "service role" --> PG
  EF -- "API key (server only)" --> RAWG
  SPA -. errors .-> Sentry
```

The browser only ever holds the public anon key. Everything it may do is decided in Postgres: row-level security policies, column-level grants (you can update your username but not your `role`), triggers (the review author's name comes from their profile, never from the client) and `SECURITY DEFINER` functions for squad invites.

```mermaid
flowchart LR
  PR["Pull request"] --> CI["CI: lint, typecheck,<br/>unit + RLS tests, build"]
  PR --> E2E["Playwright E2E<br/>+ axe accessibility"]
  PR --> SEC["Security: ZAP baseline,<br/>CodeQL, npm audit,<br/>dependency review, gitleaks"]
  CI --> LH["Lighthouse CI"]
  PR --> VP["Vercel preview deploy"] --> PD["Post-deploy: smoke tests,<br/>anon-key attack checks,<br/>Lighthouse on the real URL"]
```

## Testing

| Layer | What | Count | Runs on |
|---|---|---|---|
| Database security | Every migration replayed in [PGlite](https://pglite.dev) (Postgres in WebAssembly) with Supabase's roles and default grants recreated, then each policy attacked: anonymous writes, forged authors, self-promotion to admin, editing others' reviews, reading other squads, vote forging, rate limits, member caps, function privileges | 44 | every push |
| Production upgrade | All migrations replayed over a replica of the hand-made production schema, checking data survives and security is restored | 9 | every push |
| Edge Function | Request parsing, RAWG mapping, CORS allow-list | 19 | every push |
| Unit and component | Scoring maths, validation, redirects, helpers; React Testing Library for forms and cards | 65 | every push |
| End-to-end | Playwright against the production build with production headers and a [fake Supabase server](e2e/fake-supabase/server.ts): sign-up, reviews, invite links, voting, spinning, versus, adding games, CSP, 404s, mobile, axe accessibility on 7 pages | 33 | every push |
| Deployed smoke | Read-only checks on each Vercel deployment, including requests an attacker would make with the public key (built so they can't change data even if protection were missing) | 7 | each deploy |

Rate limiting, the "one review per game" rule and the private-squad rules are enforced by Postgres, so they're tested against Postgres, not mocked.

## Security

See the [threat model](docs/threat-model.md) for assets, attackers, mitigations and what's left. Highlights:

- Row-level security on every table, plus column grants so permissions hold even if a policy is too broad.
- Database rate limits: 5 reviews per 10 minutes and 30 a day per user, returned as HTTP 429; 10 owned squads and 16 members per squad; a Postgres fixed-window limiter for the RAWG proxy.
- Strict Content Security Policy (`script-src 'self'`, no inline scripts or styles), HSTS, `X-Frame-Options: DENY`, `nosniff`, Permissions-Policy. Defined once in [`vercel.json`](vercel.json) and served by `vite preview` too, so tests and the ZAP scan check what production sends.
- Open-redirect protection on `?next=`, https-only image URLs, input validation mirrored in [Zod](src/lib/validation.ts) and SQL constraints.
- Live votes use a data-free broadcast ping and refetch through RLS, because Realtime's `postgres_changes` doesn't apply RLS to DELETE events.

**A real finding:** while preparing this release I found the production database had drifted from the migrations. Row-level security was off and the public key could insert, update, delete and truncate both tables. The fix is [an idempotent reconcile migration](supabase/migrations/20261126110000_reconcile_live_schema.sql), tested against [a replica of the production schema](tests/db/production-2026-11-schema.sql) so the upgrade is proven before it touches production. It was then dry-run on production inside a transaction that rolled back, and applied on 2026-11-26. Afterwards, every write sent with the public key got HTTP 401, the 101 games and the existing review were intact, and the applied SQL matched the repo's files by checksum. The full write-up is in the [threat model](docs/threat-model.md#finding-production-database-was-open-2026-11-26).

## Performance

Lighthouse, desktop, production build (`npm run build:fake && npm run preview:fake`):

| Page | Performance | Accessibility | Best practices | SEO | LCP | CLS |
|---|---|---|---|---|---|---|
| Home | 99 | 100 | 100 | 100 | 0.9 s | 0 |
| Game page | 97 | 100 | 96 | 100 | 1.2 s | 0 |
| Leaderboard | 100 | 100 | 100 | 100 | 0.8 s | 0 |

The game page's 96 comes from a Content Security Policy entry in Chrome's Issues panel that doesn't reproduce in the app (no `securitypolicyviolation` events fire, and the E2E CSP test passes); it's open in [known gaps](#known-gaps). CI runs Lighthouse on every push and fails below 95 for accessibility and 90 for best practices.

- RAWG covers are requested at display size through RAWG's resize CDN: about 55 KB per card instead of a 3.7 MB original.
- Every page except Home is code-split; Sentry only downloads if a DSN is configured.
- Ratings are aggregated in SQL (`games_with_stats` view) instead of downloading every review to average in the browser.

## Decisions and tradeoffs

- **Supabase instead of a custom API.** The interesting rules (who can write what, rate limits, invites) live in Postgres, where they can't be bypassed by calling the API directly. The tradeoff is less flexibility for complex server logic; the one place that needs a secret (RAWG) is an Edge Function.
- **PGlite for database tests instead of Docker.** The whole RLS suite runs in about 3 seconds on any machine and in CI, with no containers. The tradeoff is that Supabase's `auth` schema is stubbed; [the stub](tests/db/supabase-stub.sql) recreates Supabase's default grants so a forgotten `revoke` still fails the tests.
- **A fake Supabase server for E2E instead of a hosted test project.** Tests are fast, deterministic and need no secrets. It only implements what the app calls. Real-backend coverage comes from the RLS suite and the post-deploy smoke tests.
- **Taste weights instead of collaborative filtering.** Collaborative filtering needs lots of users before it's useful; a group of five friends doesn't have that. Explicit weights work from the first review and are explainable ("Story is a strength, and it matters to you").
- **Least misery as an option, not the default.** It avoids picking something one friend hates, but on its own tends towards bland picks.

## Getting started

Requirements: Node.js 22.18 or newer.

**Try it without a Supabase project** (fake backend with seed data; sign in as `ana@example.test`, `ben@example.test` or `cleo@example.test`, password `correct-horse-42`):

```bash
npm install
npm run fake-supabase      # terminal 1
npm run dev:fake           # terminal 2, then open http://localhost:5173
```

**With your own Supabase project:**

1. `cp .env.example .env` and fill in `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
2. Apply `supabase/migrations/` in order (`supabase db push`, or paste them into the SQL editor).
3. Optionally import games: put `SUPABASE_SERVICE_ROLE_KEY` and `RAWG_API_KEY` in `.env` and run `npm run import:rawg -- --top 5000` to add RAWG's 5,000 most-added games (`--dry-run` first shows what it would fetch). `npm run import:rawg -- --backfill` fills in details for games that lack them. Each new game costs one request from RAWG's free 20,000 a month, so the script stops at a request budget (`--budget`, default 6000). Anything else can be added from the Add game page.
4. For in-app game search, deploy the Edge Function: `supabase functions deploy import-game` and set its secrets: `supabase secrets set RAWG_API_KEY=... ALLOWED_ORIGINS=https://your-site.vercel.app`.
5. `npm run dev`.

To make yourself an admin (manual game entry and review moderation), run in the SQL editor: `update public.profiles set role = 'admin' where username = 'you';`

### Scripts

The scripts call tools with `node node_modules/...` so they also work in folders whose path contains `&`, which breaks npm's Windows shims.

| Command | |
|---|---|
| `npm run dev` / `dev:fake` | Dev server against your Supabase / the fake backend |
| `npm run fake-supabase` | Start the fake Supabase server on port 54329 |
| `npm run build` / `preview` | Production build and local preview (with production headers) |
| `npm run lint` / `typecheck` | ESLint (zero warnings) and TypeScript for app and tests |
| `npm test` | Unit, component, Edge Function and database security tests |
| `npm run test:coverage` | The same with coverage thresholds |
| `npm run test:e2e` | Playwright (set `PW_CHANNEL=msedge` or `chrome` to use an installed browser) |
| `npm run import:rawg` | Import or backfill games from RAWG |

## Project structure

```
src/
├── pages/          Home, GameDetail, ForYou, Leaderboard, Squads, Squad, JoinSquad,
│                   Versus, Settings, Profile, AddGame, Auth pages
├── components/     GameCard, RadarChart (SVG), ReviewForm, GamePicker, TasteSliders, UI kit
├── context/        AuthContext (session + profile), GamesContext (catalogue)
├── lib/            api.ts (every Supabase call), scoring.ts (all ranking maths),
│                   validation.ts (Zod), errors, monitoring (Sentry), helpers
supabase/
├── migrations/     Schema, reconcile, accounts/squads/RLS, data fix, grant hardening
└── functions/      import-game Edge Function (Deno) and its tested mapping
tests/db/           PGlite harness, Supabase stub, RLS and upgrade tests
e2e/                Playwright specs, fake Supabase server, deployed smoke tests
docs/               Threat model, screenshots
```

## Known gaps

- **Email confirmation and Supabase's built-in mailer.** The free built-in sender only sends a few emails an hour, which can block sign-ups on a busy evening. For a friends-only deployment, either turn off "Confirm email" in Supabase Auth or connect a custom SMTP provider.
- **Lighthouse's CSP issue on game pages** (see Performance) is unexplained.
- **The fake Supabase server mirrors the RLS rules by hand.** If a policy changes, the PGlite tests catch the database side, but the fake has to be updated to match.
- **No offline support or push notifications** for "your squad started voting". A mobile companion (Expo) is a natural next step.
