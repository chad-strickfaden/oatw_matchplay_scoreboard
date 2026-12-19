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

## Demo data (two mock seasons)

`npm run db:demo` fills an empty database with two invented seasons for the sample players in
`src/config/demoData.ts` (match volume and the month-by-month pace are set there too). Keep it in
its own file, and start the server with the same two variables:

```sh
export OATW_DB_PATH=~/oatw-demo/demo.db OATW_UPLOAD_DIR=~/oatw-demo/scorecards OATW_STARTING_SINCE=2024-12-01T05:00:00Z
npm run db:demo
OATW_AUTH=fake OATW_BASE_URL=http://localhost:3000 npm run dev
```

Delete `~/oatw-demo` to rebuild it. Never point this at the real database. Keep the demo database
outside the repository folder: `next dev` watches the folder, and a database inside it can make the
page reload over and over.

## Points engine

`src/engine/` is pure and deterministic: `computeStandings({ config, asOf, players, matches,
vacates, initialHolders, rankSnapshots })` replays the whole history and returns standings with a
per-match breakdown, belt holders and data warnings. Nothing is stored as a running total.

- `points.ts`: scoring, resets, anti-gaming, counting modes, ranking. `toRankSnapshot` makes the daily snapshot.
- `eligibility.ts`: road-defense quota and the rematch rule.
- Every rule is a setting in `src/config/rules.ts`. Assumptions the rules text leaves open are
  listed in `rules.CHANGELOG.md` (v2) for the Commissioner to confirm.
- Not built yet: Fatal 3-way, Rumble, team (tag) standings, the dormant "cut" option, contender selection.

## Login (DiscourseConnect)

Players sign in with their OATW Discourse account; the app never sees a password.
A group member's first sign-in is his sign-up: he is pending, and can look but not play, until
the Commissioner approves him under Sign-ups in the Commissioner panel (with a note on the fee).
The Commissioner can also set a player inactive. In `fake` mode, pick "rookie" to try it.
Each player has a profile page (his name in the header) with an email address for notifications
and a Light/Dark choice; with no choice saved, the site follows his device.

## Email notifications

A player who enters an address in his profile is emailed a link to confirm it. He opens the link
while signed in, and nothing else is sent to the address until he does (at most 3 confirmation
emails a day per player). A player with a confirmed address gets an email when he is challenged, when his
challenge is answered, when a result is reported for his match, when a dispute on his match is
ruled on, and when his sign-up is decided. A belt holder with a defense deadline is reminded at
7 days and at 48 hours. The Commissioner is told about new sign-ups and disputes.

Emails are queued in the `outbox` table with the event and sent within a minute. Sending is off
until `OATW_SMTP_USER`, `OATW_SMTP_PASSWORD` and `OATW_BASE_URL` are set (see `.env.example`).
A failed email is retried up to 5 times, and dropped if it could not be sent within a day.
`OATW_AUTH` picks the mode (see `.env.example`):

- `off` (default): no app login. Use it while authentik is the only gate.
- `fake`: a local fake Discourse at `/dev/discourse` that speaks the real signed protocol.
  Run `OATW_AUTH=fake npm run dev`, then pick a user (including an "outsider" who is not in
  the group). Refused when `NODE_ENV=production`, unless `OATW_DEMO_PASSCODE` is set: that is
  the demo site for beta testers. A tester types the passcode and picks a name, an empty database
  is filled with invented seasons from `OATW_STARTING_SINCE` to today, a banner says the data is
  made up, and no email is sent. It also needs `OATW_SESSION_SECRET` (32+ chars). Start the real
  site on a fresh database, never on the demo's.
- `discourse`: the real thing. Needs `OATW_BASE_URL`, `OATW_SESSION_SECRET` (32+ chars),
  `DISCOURSE_URL`, `DISCOURSE_SSO_SECRET` and `DISCOURSE_API_KEY`. The board's admin must enable
  the DiscourseConnect provider, register this site's URL and secret, and create a read-only
  API key that can list the `OhioAgainstTheWorld` group.

Flow: `/login` sends the visitor to the board with a signed nonce; the board returns a signed
identity to `/auth/callback`; we verify the signature and nonce, check group membership through
the API, create the `players` row on first login, and set a signed 24 hour session cookie.
Membership is re-checked at each sign-in, not on every request.

## Deploy (web01)

Build the amd64 image in CI (`.github/workflows/image.yml`); web01 only pulls it.
`deploy/oatw.container` is a draft Quadlet. Persistent data is the SQLite file
on the `/data` volume. Run a single instance only (SQLite).
