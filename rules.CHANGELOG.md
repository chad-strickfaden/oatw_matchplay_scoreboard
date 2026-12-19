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

## v5: poll winners

The group poll closed Nov 29, 2026. The defaults now follow the winners.

- `beltPreset`: `full` -> `world_tag`. Only the World belt and one Tag Team belt are in play.
- The two tag belts (`tag_best_ball`, `tag_alt_shot`) are merged into one belt, `tag`. The
  challengers pick best ball or alternate shot for each title match.
- `pointsPreset`: `upset_bonuses` -> `classic` (win 2, halved 1, loss 0, no bonuses).
- `resets`: `world_secondary` -> `none`. Losing a belt no longer wipes points.
- `missedDefense`: `loss` -> `strip`. The champ is stripped and the contender takes the belt with no points.
- Added `declining` (default `top_n_cannot_decline`, top 10). It applies only to challenges that
  are posted; posting a challenge is optional. A player with no rank can always decline.
  `within_spots_below` (5 spots) and `optional` are also supported.
- Added `halvedTitle` (default `extra_holes_else_retain`). The players settle extra holes on the
  course and report the final result; a title match reported as halved leaves the belt with the champ.
- Unchanged, and matching the poll: Banana Republic starting champions, 30-day World defense with
  weather extensions, points leader as contender, all matches count with 10-month expiry, no dormant cuts.
- Added `draftRules`, the v4 defaults, so engine tests of the alternative rules do not depend on the live defaults.
- Not built yet: Rumble (May), briefcase, 2 vs 2 dual challenges as a specialty toggle, Fatal 3-way.

## v6: quick reporting

- Added `requireChallenge` (default `false`). A match no longer needs a posted challenge to count.
  Challenges still exist and are optional. A title match reported without one must include the
  current holders (or be for a vacant belt) and still obeys the rematch rule.
- Added `verification` (default `post_then_dispute`, `disputeDays: 7`). A result counts as soon as
  it is reported. Another player in the match can dispute it for 7 days after the report. A
  disputed result keeps counting until the Commissioner rules that it stands or voids it.
  `all_confirm` keeps the old flow, where every player must confirm before points post.
- Title matches still need a scorecard photo.
- Matches and challenges store the tag format (`best_ball` / `alt_shot`). It is required for a
  Tag Team title match and is the challengers' pick.
- Anti-gaming limits are unchanged and apply to quick reports: repeat-opponent limit (2 per 90
  days) and the ducking limit. The monthly loss cap has no effect under `classic` (a loss is 0).
