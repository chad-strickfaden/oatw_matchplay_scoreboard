# OATW Belt Tracker

Belt board, rankings and rules engine for Ohio Against The World. See
[AGENTS.md](AGENTS.md) for the rules and priorities.

Stack: Next.js (standalone), SQLite via better-sqlite3 + Drizzle, Vitest.

## Develop

```sh
npm install
npm run dev        # http://localhost:3000, migrates and seeds ./data/oatw.db on first request
npm test
npm run typecheck
```

- Rules live in `src/config/rules.ts` (bump `version`, add to `rules.CHANGELOG.md`).
- Starting champions are chosen by `rules.startingChampions`; seed data is in `src/config/seedData.ts`.
- Schema changes: edit `src/db/schema.ts`, then `npm run db:generate`.
  (On an external macOS drive, macOS drops `._*` files that break drizzle-kit.
  Generate with `--out` on an internal disk and copy the result into `drizzle/`.)

## Deploy (web01)

Build the amd64 image in CI (`.github/workflows/image.yml`); web01 only pulls it.
`deploy/oatw.container` is a draft Quadlet. Persistent data is the SQLite file
on the `/data` volume. Run a single instance only (SQLite).
