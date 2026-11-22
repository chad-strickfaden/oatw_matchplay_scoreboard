# Rules config changelog

Every change to `src/config/rules.ts` gets a version bump and an entry here.

## v1 (draft defaults)

- Belt preset: full card. Starting champions: Banana Republic holders.
- World defense window: 30 days, weather extensions in 7-day chunks capped at 21.
- `startingChampionsSince` is a placeholder (poll close) until the Commissioner sets it.

## v2 (points engine settings)

- Added points preset (default: option A upset bonuses), counting mode (default: expire at 10 months),
  resets (world + secondary), anti-gaming thresholds, tiebreaker order, dormant handling,
  road-defense quota and rematch rule.
- Assumptions to confirm with the Commissioner (not stated in the rules):
  - A halved title match where the champ retains counts as a successful defense (+2).
  - Defense bonus is not paid on the Open belt.
  - Winning a vacant belt pays the +3 belt bonus (the once-per-pair limit needs a previous holder).
  - In 2v2 / tag matches, upset and long-shot ranks use the best-ranked opponent; cross-region
    applies if any opponent is from another region.
  - The dual-challenge multiplier applies to every point in the match; the monthly loss cap
    applies after the multiplier.
  - Repeat-opponent counting includes every non-voided match in the window, including ones that
    scored zero.
  - A reset also wipes the match that caused it.
  - Per-match-minimum mode ranks by average points per match; players under the minimum are unranked.
  - Dormant "cut" option is not implemented yet (only none / hidden).

## v3

- Added `secondaryEligibleRanks` (default ranks 2 to 10), used to highlight Secondary-eligible players on the rankings page.

## v4

- Added `antiGaming.duckingLimit` (default 3 declines in 30 days; the next challenge must be accepted).
- Challenge creation now enforces, with no new settings: a title challenge must target the current
  holders (any challenger may take a vacant belt), tag belts need a tag match and every other belt
  a singles match, and `rematchRule` is applied when challenging for a belt.
- Assumption to confirm: for a tag team, a decline counts toward the ducking limit of every
  member of the challenged side, since the database does not record which partner declined.
