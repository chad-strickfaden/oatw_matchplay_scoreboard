# AGENTS.md: OATW Belt Tracker

Guidance for coding agents working on this repository. Read this whole file before making changes.

## What this is

A website for **Ohio Against The World (OATW)**, a group of golfers spread across Ohio. They play year-round **net match play** for WWE-style **title belts**. The site is the source of truth for:

- who holds each belt
- the points rankings
- challenges and match results
- title defense deadlines

The 2026 match play bracket was never finished. This belt system replaces it. The tone is fun, trash-talky and pro-wrestling flavored ("Be weird. Be cut throat."), so the UI copy can be bombastic, but the rules engine must be boringly correct.

**The Commissioner is persistentlyoverpar.** The Commissioner has admin powers and the final word on disputes, weather extensions and anything the rules don't cover.

## Rules status: build it configurable

Many rules are being decided by a group poll on the OATW Discourse board. **Polls close Sunday, November 29, 2026 at 11:59 PM ET.** Until then, and probably after (the group will tweak things), every rule marked **[CONFIG]** below must be a setting in a single rules config, not hard-coded. The value shown is the current draft default. Alternatives from the poll are listed so the config can support them.

When a rule changes, it should be a config edit plus a test update, not a refactor.

## Core concepts

### Players
- Each player has a Discourse username (their identity), a display name, a **home region**, and an official **GHIN Handicap Index**.
- Only members of the Discourse group `OhioAgainstTheWorld` can participate.

### Regions
Five home regions. Used for anti-concentration rules. **[CONFIG]**, since the group may redraw them.

| Region | Anchor cities |
| --- | --- |
| Northeast | Cleveland, Akron, Canton, Youngstown |
| Southwest | Cincinnati, Dayton |
| Central | Columbus |
| Northwest | Toledo, Findlay, Lima |
| Southeast | Athens, Zanesville, Marietta |

### Belts
| Belt | Eligible holders | Won by |
| --- | --- | --- |
| World | Anyone | Beating the champ in a title match, a briefcase cash-in, or a forfeit |
| Secondary | Players ranked 2 to 10 | Beating the holder in a title match |
| Open | Anyone | Beating the holder in any match where the belt was called on the first tee |
| Tag: Best Ball | Two-player teams | Beating the holders in a four-ball match |
| Tag: Alternate Shot | Two-player teams | Beating the holders in a foursomes match |

- **[CONFIG]** which belts are active. Poll options: World only / World + Tag / World, Secondary, Tag / Full card (default).
- A vacant belt is won by the first sanctioned match for it.
- One team can hold both tag belts. A new partner pairing is a new team, and its team points start at zero.
- Whoever holds the World belt at **11:59 PM ET on October 31** is Season Champion.
- Keep a full **title history** per belt (every reign: holder, won date, lost date, defenses, how won and lost). This is a core feature, not an afterthought.

### Starting champions
**[CONFIG]**, pending the poll:
- **Option A ("Banana Republic" holders):** World = `@wreckhockey`. Tag Best Ball = `@wreckhockey` + `@AZacOfAllTrades`. All other belts vacant.
- **Option B (last bracket champion):** World = `@methridge`. All other belts vacant.

Seed data should include both, selectable by config.

Background for the seed data:
- `@wreckhockey` beat `@AZacOfAllTrades` 2&1 at Turnberry (Pickerington).
- `@wreckhockey` and `@AZacOfAllTrades` beat Pop City (`@cussingmussel` and `@spicychimis`) 1 up at Ohio State Scarlet, at 80% handicap.

## Matches

- **Default format:** 18 holes, net match play.
- **Handicaps:** USGA (World Handicap System) recommended allowances for each format, stored as config per format. Don't hard-code percentages in logic. Typical values are 100% for singles, 90% for four-ball and 50% of the combined index for foursomes, but confirm them against the current USGA tables before shipping.
- **Index lock:** each player's index is locked on the 1st of each month for that month's matches. The Commissioner can override a player's index (for example, apply their 12-month low).
- **Results:** a match result is `win / loss / halved`, plus the margin (for example "2&1" or "1 up").
- **Halved title matches [CONFIG]:** champ retains / sudden-death extra holes / replay within 7 days / extra holes if the course allows, otherwise champ retains.

### Match types
| Type | Notes |
| --- | --- |
| Singles | Default |
| Title match | Any belt on the line. Mandatory when it's a scheduled World defense |
| Open belt call | A singles match where the Open belt was called on the first tee. Record who called it |
| Tag | Best Ball or Alternate Shot, for a tag belt |
| Dual challenge (2 vs 2) | Best ball for ranking points only, at a points multiplier **[CONFIG, default 1.5x]** |
| Fatal 3-way | Three players, each playing a net match vs. the other two at once. Best record wins. For a title, the champ can lose the belt without losing both matches. The tiebreak for tied records is **[CONFIG]** |
| Rumble | Many players, and the worst net score each hole is eliminated. The last player standing earns a World title shot. Held at Findlay the first weekend of May. The tiebreak for elimination ties is **[CONFIG]** |

Specialty types (Briefcase, Rumble, Fatal 3-way, Dual challenge) are each a **[CONFIG]** on/off toggle pending the poll.

### Verification
- Both players (or all players) must confirm a result before points post.
- Title matches require a scorecard photo upload.
- The Commissioner can void, edit or force-confirm any result. Every Commissioner action is logged in an audit trail.

## Challenges

- **Every challenge must be posted on the Discourse board with an @ tag.** No post, no points. Each challenge record stores the URL of its Discourse post. Deadlines start from the post time.
- Anyone can challenge anyone for a ranked match.
- **Declining [CONFIG]:** all optional (default) / can't decline a challenger within 5 spots below you / top 10 can't decline. Forced challenges must be played within **[CONFIG, default 21 days]** of the post.
- **Ducking limit:** a player who declines 3 posted challenges in 30 days must accept the next one.
- **Rematch rule:** after losing a title challenge, a player can't challenge for that belt again until at least one other challenger has had a title match against the winner.

## World title defenses

- **Defense window [CONFIG]:** every 30 days (default) / every 3 weeks / at every roost event.
- **Weather extensions:** the Commissioner can grant extensions in 7-day chunks with proof (course closure). The total extension per window is capped at 21 days, since a simulator round is always an option.
- **Contender selection [CONFIG]:** points leader / Secondary champ / No. 1 contender match between the two.
  - If the Secondary champ gets a shot and loses, they need 2 wins before another World shot.
- **Missed defense [CONFIG]:**
  - **Default:** counts as a loss. The contender takes the belt and earns win points, and the champ's points reset to zero.
  - **Alternative:** the champ is stripped and the belt goes to the contender with no points.
  - **Alternative:** one free extension per reign, then it counts as a loss.
- **Vacating** a belt voluntarily counts as a title loss, including the points reset.
- **Money in the Bank briefcase:** awarded at a designated event. The holder can cash it in for an immediate World title match within 6 months, with 48 hours' notice to the champ. One use. Cashing in bypasses contender selection.
- **Road defense:** at least 1 of every 3 World defenses must be against a challenger from a different home region. If the quota isn't met and the next contender is from the champ's region, the highest-ranked out-of-region player gets the shot instead. On road defenses, the challenger picks the course (or a midpoint).

## Points engine

This is the heart of the app. Implement it as a **pure, deterministic, fully unit-tested module** that takes the match history plus the config and returns standings. Recompute from history. Never store points as mutable running totals that can drift.

### Points table [CONFIG]
Default (option A, "upset bonuses"):

| Event | Points |
| --- | --- |
| Win | 3 |
| Halved | 1.5 |
| Loss | 1 |
| Upset bonus | +1 per 5 ranking spots the opponent is above the winner, **capped at +3** |
| Belt won | +3 (only once per opponent per season, and not for the Open belt) |
| Successful title defense | +2 |
| Long-shot loss (losing to someone more than 10 spots above you) | -1 |
| Cross-region match (opponent from another home region) | +1, win or lose |

Alternatives the config must support:
- **Option B, King of the Mountain:** loss/tie 1, win 2, beat a champ 3, win as champ 4.
- **Option C, classic:** win 2, tie 1, loss 0.

### What counts [CONFIG]
- **Default:** all matches count, and each match's points expire 10 months after it was played.
- **Alternatives:** best 12 matches / points per match with a 6-match minimum / last 10 matches only.

### Resets [CONFIG]
- **Default:** losing the World or Secondary belt (including by forfeit or vacating) resets that player's points to zero.
- **Alternatives:** every belt resets / no reset.
- A reset wipes points earned before the reset timestamp. Points from later matches count normally.

### Anti-gaming rules
These are defaults. Make each threshold configurable.
- **Repeat opponent limit:** only a player's first 2 matches against the same opponent in a rolling 90 days earn points. Later ones score zero. Apply this per player in tag and dual matches too.
- **Monthly loss cap:** loss points are capped at 4 per player per calendar month. This includes dual challenges.
- **Upset bonus anti-tanking:** compute the upset bonus from the winner's **highest** rank in the prior 60 days, not their current rank, and from the opponent's rank at the time the result is confirmed.
- **Open belt:** Open belt wins earn match points only, with no +3 belt bonus.
- **Belt passing:** the +3 belt bonus is paid only once per (winner, previous holder) pair per season.

### Rankings
- Rank by total points. Ties are broken by more wins, then head-to-head, then most recent win **[CONFIG]**.
- **Dormant players [CONFIG]:**
  - **Default:** no cuts, and points just age off.
  - **Alternative:** cut if 0 matches by 4/30 or fewer than 2 by 6/30.
  - **Alternative:** hidden from the rankings after 90 days without a match, and shown again after their next one.
- **Rank snapshots:** store a daily snapshot of the rankings. Upset bonuses and the anti-tanking rule need historical ranks.

### Required tests
At minimum, cover:
- each points option
- each counting option
- point aging at exactly 10 months
- resets
- the repeat-opponent limit at the 2nd and 3rd match
- the monthly loss cap
- the upset bonus cap and anti-tanking lookback
- belt bonus once per pair
- forfeit handling
- the road defense quota
- rematch rule eligibility

## Site features (in priority order)

1. **Belt board (home page):** current holder of each belt, days held, defenses, and next World defense deadline with a countdown. Big, loud, wrestling-poster energy.
2. **Rankings:** the points table with region filters, a Secondary-eligible (2 to 10) highlight, and each player's points breakdown.
3. **Report a result:** a form for players, with opponent confirmation, scorecard upload for title matches, and the Discourse challenge URL.
4. **Challenges:** open, accepted, declined and expired challenges, with deadlines.
5. **Player profile:** record, reigns, region, match history, and head-to-head.
6. **Title history:** every reign of every belt, the lineage.
7. **Commissioner panel:** edit or void results, grant extensions, override indexes, set config, award the briefcase, and run the Rumble. Everything is audit-logged.
8. **Region view:** where each belt has been, and how many defenses went to each region.

### Nice to have
- **Discourse integration:** log in with DiscourseConnect (SSO) and restrict access to the `OhioAgainstTheWorld` group. Auto-post results and belt changes to a Discourse thread through the Discourse API.
- **Notifications:** a 7-day and 48-hour warning before a World defense deadline, and a briefcase cash-in alert.

## Tech notes

- The stack isn't chosen yet. Follow whatever is already in the repository. If the repository is empty, ask the Commissioner before choosing.
- Store all timestamps in UTC, and display them in America/New_York.
- No secrets in the repository. Discourse API keys and SSO secrets go in environment variables.
- Keep rules config in one file or table, versioned, with a changelog. Standings should be recomputable under any historical config version.

## Glossary

| Term | Meaning |
| --- | --- |
| Net match play | Hole-by-hole match using handicap strokes |
| Four-ball | Best ball of two partners per side |
| Foursomes | Alternate shot, one ball per side |
| Roost events | The group's regular get-togethers, which can double as title nights |
| Banana Republic champ | A self-declared champion from before the system started |
| Commissioner | persistentlyoverpar, the admin with final say |
