# Contributing to Hermes Duet

Thanks for looking at Hermes Duet. This is an unofficial community project — not affiliated with
Nous Research or Anthropic — and contributions are welcome.

## Quick links

| What | Where |
|---|---|
| Install & run | [README.md → Quick start](README.md#quick-start) |
| Deploy / upgrade | [docs/DEPLOY.md](docs/DEPLOY.md) |
| Audit status | [GAPS.md](GAPS.md) |
| License | [MIT](LICENSE) |

## How to contribute

1. **Fork** the repo and create a branch from `main`.
2. Make your changes — see the conventions below.
3. Open a **pull request** to `main`. CI must be green before merge.

CI runs path-filtered jobs (typecheck, sharded server tests, isolation tests, web tests, shared/script
tests, build, dep audit, Windows, Docker), so a docs-only or web-only PR skips what it didn't touch.

### What makes a good PR

- **One concern per PR.** A bug fix, a feature, or a docs update — not all three.
- **Tests for behavior changes.** If you change `server/` or `web/`, add or update the relevant `*.test.ts` file.
  Run `bun test` locally (no Hermes needed) and `bun run typecheck` before pushing.
- **Docs follow code.** A behavior change and its documentation update belong in the same PR — see the
  three-places rule below.

## Commit messages

Recent history uses [Conventional Commits](https://www.conventionalcommits.org/) and CI is heading that way.
Please follow the pattern:

```
<type>(optional scope): short summary

Body if needed.
```

| Type | When |
|---|---|
| `fix` | Bug fix |
| `feat` | New feature or capability |
| `docs` | Documentation only |
| `ci` | CI / workflow changes |
| `build(deps)` | Dependency bumps (dependabot uses this) |
| `chore` | Refactors, cleanups, non-user-facing work |
| `test` | Test-only changes |
| `perf` | Performance improvements |

Examples: `fix(server): stop double-queuing steers on restart`, `docs: add CONTRIBUTING.md`.

## The three-places rule (env vars & config)

Any new environment variable or configuration setting **must** land in all three of these in the same PR:

1. [`.env.example`](.env.example)
2. The [Configuration table in README.md](README.md#configuration)
3. The [Environment table in docs/DEPLOY.md](docs/DEPLOY.md#environment)

This drift is what commits like `812861d` keep fixing — make it a rule so it stops recurring.

## Lockfile

Never hand-edit `bun.lock`. Run `bun install` and commit the resulting lockfile. CI uses
`--frozen-lockfile`, and the lockfile v2 format requires **Bun ≥ 1.4.2**.

## Schema changes

Hermes Duet uses SQLite with `PRAGMA user_version` for migration versioning. If you change the schema:

- Bump the schema version in `server/schema.ts`.
- Keep migrations **additive** (new columns, new tables — avoid destructive changes).
- The server copies the database to `data/backups/duet-v<version>-<timestamp>.db` (three kept) before
  applying a version bump, so a bad migration is recoverable.
- Add or adjust the migration tests in `server/schema.test.ts`.

## Security

### Reporting vulnerabilities

**Please use [GitHub private vulnerability reporting](https://github.com/DevvGwardo/hermes-duet/security/advisories/new)** instead of a public issue or PR. A private advisory lets us fix the problem before disclosing it.

### Security-sensitive code

The following areas are security-critical. Changes here get extra scrutiny:

- **Pairing & auth** (`server/auth.ts`, `server/index.ts` device checks)
- **Approval gate** (`server/approval.ts`, `server/runs/manager.ts`)
- **Outbound safety scan** (`server/safety.ts`)
- **Payment card issuance** (`server/payments.ts`)
- **Upload handling** (`server/multipart.ts`)
- **Live browser input** (`server/browser.ts`)
- **Deliverable sandbox** (CSP headers in `server/index.ts`)

Don't weaken the Security section's claims in README.md to match new code. If new code can't meet
those claims, the code needs to change, not the docs.

## Scope

A few things that are intentionally out of scope right now:

- **Native iOS / Android apps** — the PWA is deliberate; a native shell is deferred until the web
  surface is stable ([parity §4.11](docs/CLAUDE-DUET-PARITY.md#411-nativemobile-polish)).
- **Multi-agent / multi-gateway** — one Hermes gateway per install today.
- **Nous Research affiliation** — this is a community project. Don't add branding or copy that implies
  official status.

## Development setup

```sh
git clone https://github.com/DevvGwardo/hermes-duet && cd hermes-duet
bun install && bun run build
```

Useful commands:

```sh
bun run dev:server     # API with --watch on :7456
bun run dev:web        # Vite on :5476, proxied to the API
bun run typecheck      # TypeScript check
bun test               # unit tests (no Hermes needed)
bun run demo           # demo instance on :7466
bun run brand          # regenerate docs/brand/*.png (needs Playwright browsers)
bun run smoke          # live end-to-end checks against real Hermes
```

The smoke tests spend real model turns and write items into your thread.

## Updating an existing install

If you're a user (not a contributor) looking to update:

```sh
git pull
bun install && bun run build
hermes-duet restart
hermes-duet doctor
```

The server automatically backs up the database before schema migrations. See
[docs/DEPLOY.md → Upgrades](docs/DEPLOY.md#upgrades) for the full details.

## AI-assisted contributions

Contributions that use AI tools (Copilot, Claude, etc.) are welcome, but you are responsible for
reviewing and understanding every line you submit. AI-generated code must pass the same bar as
hand-written code: tested, typed, and matching the conventions here.

## Code of conduct

Be respectful. This is a small project with a small community. Harassment, spam and bad-faith
contributions will be removed.

## Questions?

Open a [discussion](https://github.com/DevvGwardo/hermes-duet/discussions) or file an
[issue](https://github.com/DevvGwardo/hermes-duet/issues). For security issues, use the
[private reporting link](https://github.com/DevvGwardo/hermes-duet/security/advisories/new) above.
