---
date: 2026-11-26T23:55:00+01:00
researcher: Cursor agent
git_commit: ecd85d0288407b52a06cdbf2dc86709411dfbe1c
branch: chore/archive-tie-breaker-and-tiles
repository: decision-maker
topic: "Ground rollout Phase 1 of test-plan.md: where ranking, tie and wheel-eligibility rules live, and what is the cheapest test layer"
tags: [research, codebase, weighted-sum, ranking, tie-breaker, testing]
status: complete
last_updated: 2026-11-26
last_updated_by: Cursor agent
---

# Research: Ranking correctness (test-plan Phase 1, Risks #1, #2, #7)

**Date**: 2026-11-26
**Git Commit**: ecd85d0288407b52a06cdbf2dc86709411dfbe1c (working tree has uncommitted `context/` and `.claude/` files only)
**Branch**: chore/archive-tie-breaker-and-tiles

## Research Question

For Risks #1 (wrong score or order), #2 (wrong tie or partial-score place/marker) and #7 (wrong tie-wheel eligibility) in `context/foundation/test-plan.md`: where does each failure surface in code, does the planned response guidance hold, what tests exist, and what is the cheapest useful layer?

## Summary

- All three risks run through two exported pure functions in `src/lib/weighted-sum.ts`: `rankOptions` (totals, rank, completeness) and `tieBreakCandidates` (wheel eligibility). The file has no imports (inspected: whole file, lines 1-106), so it can be unit tested with a plain Vitest node environment and no Astro or Supabase.
- The view does not recompute totals or ranks: `DecisionTable.astro` reads `row.total`, `row.rank` and `row.missing` from the ranking it is given. Two markers ARE derived in the view: the `incomplete (N missing)` badge from `missing > 0`, and the `tie` badge from counting rows that share a `rank`. So the unit layer proves the rank, total and complete values that feed those badges, not the badges themselves.
- There are 0 unit tests in the repo and no test runner config (inspected: repo root, `package.json` scripts). The only automated check that exercises ranking is `scripts/smoke.mjs`, which already asserts totals, ranks, tie and incomplete markers, and wheel presence against a live server for a fixed set of scenarios. Its expected values are hard-coded literals, not computed by the code under test.
- The unit layer therefore adds fast, server-free feedback and boundary cases the smoke does not enumerate; it does not replace the smoke's rendered-output assertions.
- The planned response guidance holds with two refinements, listed under "Response guidance verdicts".

## Detailed Findings

### Ranking logic (Risks #1, #2)

- `rankOptions(options, criteria, scores)` returns `RankedOption[] | null` (`src/lib/weighted-sum.ts:37-41`). Each entry has `optionId`, `total`, `scored`, `missing`, `complete`, `rank` (`weighted-sum.ts:12-26`).
- `total` is the sum of `weight * value` over only the criteria that have a score; a missing score adds nothing and is counted in `missing`, not treated as 0 (`weighted-sum.ts:31, 70-80`). This matches the PRD rule for partial scores ("suma istniejących ocen", `context/foundation/prd.md` US-01 addendum).
- `missing` is `criteria count - scored count`, and `complete` is `missing === 0` (`weighted-sum.ts:79-80`).
- With no usable score at all, the function returns `null` (`weighted-sum.ts:67`); the view then shows "No scores yet." (`DecisionTable.astro:131`).
- Ordering is by total descending using a stable sort; options with equal totals keep input order (`weighted-sum.ts:83-84`). The code comment says the within-tie order carries no meaning (`weighted-sum.ts:33, 83`; the archived tie-breaker plan states the same, plan line 18), so a test must not assert it.
- Rank is competition style: equal totals share a rank and the next distinct total skips the tied group (1, 1, 3) (`weighted-sum.ts:24-25, 86-90`). The PRD says equal totals share a place and carry a tie marker (`prd.md` US-01 addendum) and does not state the skip rule; the skip rule is covered by the existing smoke (`scripts/smoke.mjs:422-424`: ranks 1, 1, 3 and no rank 2).
- Defensive behaviours documented in the function's comment: scores that reference an unknown option or criterion are ignored, and for a duplicate (option, criterion) pair the last score wins (`weighted-sum.ts:32, 56-64`). The database also enforces one score per pair through the upsert conflict key (`src/pages/api/scores.ts:93`), so these paths are defensive, not user-reachable in the inspected flow.
- Input ranges are enforced outside this function: score value 1-5 by the database check `scores_value_range` (`supabase/migrations/20261116232000_create_scores.sql:7`), weight 1-5 by `criteria_weight_range` (`supabase/migrations/20261011183800_create_options_and_criteria.sql:108`), and score parsing by `z.coerce.number().int().min(1).max(5)` (`src/pages/api/scores.ts:5`). The function itself does not validate ranges; that is Risk #4 (Phase 2).

### Tie markers and rendering (Risk #2)

- The ranking is computed server-side in the page and passed down (`src/pages/dashboard.astro:105-118`).
- `DecisionTable.astro` builds `rankCounts` (rows per rank) at lines 42-44, shows `{row.rank}.` and `Total {row.total}` at 108-109, `incomplete ({row.missing} missing)` when `row.missing > 0` at 110, and the `tie` badge when more than one row has that rank at 111. No total or rank is recomputed there.
- Consequence: a wrong `tie` or `incomplete` badge can come either from wrong `rank` and `missing` values (unit-testable) or from the view's counting logic (smoke-testable). The existing smoke covers the view side for these cases: tie badge absent before scores (`smoke.mjs:344`), complete and partial grids (`359-369`), tie including an incomplete option (`414-416`), equal totals with rank skip (`422-424`).

### Wheel eligibility (Risk #7)

- `tieBreakCandidates(ranked)` returns `[]` for a `null` ranking; otherwise takes entries with `rank === 1` and returns their ids only when there are at least two and every one has `complete === true` (`weighted-sum.ts:100-107`). Ties below first place never qualify because only `rank === 1` entries are considered.
- The page turns candidate ids into option rows in table order and sets the shared total from the first ranked entry (`dashboard.astro:119-121`). The view renders the section only when `tieCandidates.length > 1` (`DecisionDashboard.astro:141`).
- The wheel component and its draw are out of scope for this phase (test-plan §7: spin animation and randomness).
- Existing smoke coverage: no tie-breaker for a clear leader (`smoke.mjs:352-354, 406-408`), no tie-breaker when the first-place group includes an incomplete option (`414-416`), tie-breaker with only the two tied options (`427-431`), no tie-breaker for a second account (`485-487`).

### Existing tests and tooling

- Test files: 0. Test runner config: none (repo root listing; `package.json` has no `test` script).
- `package.json` scripts: `dev`, `build`, `preview`, `astro`, `lint`, `lint:fix`, `format`, `smoke`.
- CI (`.github/workflows/ci.yml`) runs lint, `astro check`, build, and a smoke job against local Supabase; there is no unit test step.
- `tsconfig.json` includes `**/*`, so test files will be type-checked by `astro check` and linted by ESLint with `strictTypeChecked` and `projectService` (`tsconfig.json:3`, `eslint.config.js:17-23`). Tests must satisfy those rules (for example no unused vars, typed imports).
- Compatibility check for the planned runner (dated 2026-11-26): `npm view vitest@5.1.2` reports engines `node ^22.12.0 || ^24.0.0 || >=26.0.0` and peer `vite ^6.4.0 || ^7.0.0 || ^8.0.0`. The repo pins Node 22.14.0 in `.nvmrc`, CI uses Node 22, and the installed Vite is 8.3.0 (`node_modules/vite`). No conflict found. Vitest has not been installed or run here.

## Response guidance verdicts

| Risk | Plan guidance | Verdict |
|------|---------------|---------|
| #1 | Prove hand-computed PRD examples give exact score and order; challenge "display agrees with scoring" | Holds. Display does not recompute totals or ranks (`DecisionTable.astro:108-109`), so the logic function is the single place to prove. Oracle must be hand-computed from weights and scores, not from the function. |
| #2 | Ties share a place, missing scores are skipped, incomplete options are marked; cheapest layer unit | Partly refined. Unit proves `rank`, `total`, `missing`, `complete`. The `tie` and `incomplete` badges are derived in the view (`DecisionTable.astro:42-44, 110-111`) and are already asserted by the smoke; do not claim unit tests prove the badges. |
| #7 | Wheel offered only for a fully scored first-place group of 2 or more; never alters ranking data | Holds. Eligibility is a pure function. "Never alters ranking data" is guaranteed structurally because the function only reads its argument; a test can assert the input ranking is not mutated. |

No risk is speculative and no hot-spot citation is misleading: `src/lib` is where the logic lives (hot-spot dir `src/lib`, 2 commits touching `weighted-sum.ts` in 30 days per the plan scan).

## Test-layer notes for planning

- Cheapest layer: unit tests importing `@/lib/weighted-sum` or a relative path. No Astro, Supabase, DOM or network needed.
- Runner setup: a plain `vitest.config.ts` (node environment, alias `@` to `./src`) is sufficient for this file because it has no Astro imports. `getViteConfig` (named in test-plan §4) would load `astro.config.mjs` including the Cloudflare adapter; whether that works under Vitest was not tested here. Plan should try the plain config first and record the result.
- Oracle sources that are independent of the code: PRD US-01 and Business Logic rules (`prd.md` US-01 addendum, Business Logic Changes), and the user's hand-written examples in the smoke scenarios (for example Total 20 and Total 4, ScoreA and ScoreB at Total 7).
- Cases to cover (behaviours from PRD, not from the code): single option; clear leader; two-way tie at first place; three-way result 1, 1, 3; tie below first place; partial scores with missing counted but not as 0; an incomplete option whose partial total ties a complete option; options with no scores while others have scores; `null` for no scores; eligibility true only for a fully scored first-place group of 2 or more; eligibility false for single leader, incomplete member, tie below first, `null`; eligibility does not change the input array.
- Anti-patterns to avoid: asserting within-tie order (documented as meaningless); asserting only the happy path; computing the expected total with the same formula as the code.

## Code References

- `src/lib/weighted-sum.ts:37-91` - `rankOptions`: totals, missing, completeness, ordering, rank
- `src/lib/weighted-sum.ts:100-107` - `tieBreakCandidates`: wheel eligibility
- `src/pages/dashboard.astro:105-121` - ranking computed server-side, tie candidates and shared total derived
- `src/components/dashboard/DecisionTable.astro:42-44, 108-111` - rank counts, rank and total display, incomplete and tie badges
- `src/components/dashboard/DecisionDashboard.astro:141` - tie-breaker section rendered only when more than one candidate
- `src/pages/api/scores.ts:5, 93` - score parsing (1-5) and upsert conflict key
- `scripts/smoke.mjs:332-513` - existing ranking, tie and wheel assertions against a live server
- `supabase/migrations/20261116232000_create_scores.sql:7` - score range check
- `supabase/migrations/20261011183800_create_options_and_criteria.sql:108` - weight range check
- `.github/workflows/ci.yml` - CI jobs (no unit test step)

## Architecture Insights

- Pure-logic modules in `src/lib` are the project's convention for rules that must be shared by page and view (`weighted-sum.ts`); keeping tests next to or beside them requires no framework change.
- The page computes and the view only displays, which is why a logic test gives the strongest signal per cost for Risks #1 and #7.
- Smoke assertions run against a rendered page with literal expected totals, which makes them a second, independent check on the same rules.

## Historical Context (from prior changes)

- `context/archive/2026-11-16-tie-breaker-wheel/plan.md` - decided that the wheel appears only when the whole first-place group is fully scored, and that the ranking is never changed by the wheel (plan lines 17, 36).
- `context/changes/weighted-ranking/change.md` - S-03 ranking change (status implemented); partial-score and tie semantics are recorded in `prd.md` US-01 addendum (2026-11-16).

## Related Research

- `context/archive/2026-11-16-tie-breaker-wheel/research.md` - earlier exploration of the first-place group and the incomplete-option case.

## Open Questions

- Does `getViteConfig` from `astro/config` work with the Cloudflare adapter under Vitest? Not needed for this phase if the plain config is used; worth recording if the plan tries it.
- The PRD does not state the rank-skip rule (1, 1, 3). It is established only by the code comment and the smoke. A unit test for it asserts accepted behaviour, not a PRD requirement; the plan should label it as such.
