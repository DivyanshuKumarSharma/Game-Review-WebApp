# Security policy

## Reporting a vulnerability

Please don't open a public issue for security problems. Use GitHub's private vulnerability reporting on this repository (**Security → Report a vulnerability**). I'll acknowledge reports within a week.

Useful details: what an attacker can do, the steps or request to reproduce it, and whether it needs an account.

## Scope

In scope: this repository's code, its database migrations and policies, the `import-game` Edge Function, and the deployed site's configuration.

Out of scope: Supabase, Vercel and RAWG themselves, denial of service by volume, and findings that need a compromised device.

See [docs/threat-model.md](docs/threat-model.md) for the design and known residual risks.
