# Ranking Correctness Tests — Plan Brief

> Full plan: `context/changes/testing-ranking-correctness/plan.md`
> Research: `context/changes/testing-ranking-correctness/research.md`

## What & Why

Add the project's first unit tests, for the two pure rules that decide the ranking the user trusts: `rankOptions` and `tieBreakCandidates`. This is rollout Phase 1 of `context/foundation/test-plan.md` and defends Risks #1 (wrong score or order), #2 (wrong place, tie or partial-score values) and #7 (wrong tie-wheel eligibility).

## Starting Point

There is no test runner and no test file; the only automated check of ranking is `scripts/smoke.mjs` against a live server. The logic lives in `src/lib/weighted-sum.ts`, has no imports, and the view only derives the `tie` and `incomplete` badges from its output.

## Desired End State

`npm test` runs a fast Vitest suite with no server or database and fails when the formula, the partial-score rule, the tie ranking or the wheel rule is broken. `AGENTS.md` and test-plan §6 explain how to add a similar test.

## Key Decisions Made

| Decision | Choice | Why | Source |
| -------- | ------ | --- | ------ |
| Test layer | Unit tests on the two pure functions | Cheapest layer that proves Risks #1, #2, #7; the view does not recompute totals | Research |
| Runner config | Plain `vitest.config.ts`, no `getViteConfig` | The logic file has no Astro imports; avoids loading the Cloudflare adapter | Research |
| Oracle | Hand-computed totals from one fixture table; eligibility inputs written as literal ranked entries | Avoids tests that copy the code's own answer | Plan |
| Within-tie order | Never asserted | The code documents it as meaningless | Research |
| Rank skip (1, 1, 3) | Tested, labelled as accepted behaviour | Not in the PRD; set by code and smoke | Research |
| Test file location | Beside the unit: `src/lib/weighted-sum.test.ts` | Simplest convention, becomes the §6 cookbook entry | Plan (user) |
| Where tests run | `npm test` only for now | CI wiring is rollout Phase 4 | Plan (user) |

## Scope

**In scope:** Vitest bootstrap, `rankOptions` suite, `tieBreakCandidates` suite, `AGENTS.md` Testing update, test-plan §6.1 and §6.2.

**Out of scope:** rendered badge tests, the wheel component, API and database tests, any CI or pre-commit change, coverage thresholds, defensive-path tests.

## Architecture / Approach

One small fixture family (criteria weights 3, 2, 5; options A, B, C, D, K, G, H, I) with every total checkable by hand. Tests call the public functions only, compare tied results as sets, and verify non-mutation of inputs. Each phase lands green on its own.

## Phases at a Glance

| Phase | What it delivers | Key risk |
| ----- | ---------------- | -------- |
| 1. Bootstrap the runner | Vitest, plain config, `npm test`, one trivial test | A test file or config tripping `astro check` or ESLint strict rules |
| 2. Ranking and tie tests | `rankOptions` suite for Risks #1 and #2 | Expected values drifting into copies of the code's logic |
| 3. Eligibility tests and docs | `tieBreakCandidates` suite, `AGENTS.md` and §6 cookbook | Docs claiming CI coverage that is not wired yet |

**Prerequisites:** none beyond the installed toolchain (Node 22.14, Vite 8.3).
**Estimated effort:** ~1-2 sessions across 3 small phases.

## Open Risks & Assumptions

- Assumes Vitest 5.1.2 installs and runs under the repo's strict ESLint and `astro check` setup; Phase 1 verifies it.
- The PRD does not state the 1, 1, 3 rank-skip rule; if the product owner prefers 1, 1, 2 the code and one test change together.

## Success Criteria (Summary)

- `npm test` passes in seconds and goes red when the formula or the wheel rule is deliberately broken.
- Lint, `astro check` and build stay green.
- A new contributor can add a ranking test by following `AGENTS.md` and test-plan §6.
