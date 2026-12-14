---
date: 2026-11-27T00:50:00+01:00
researcher: Cursor agent
git_commit: bc7d04f3ee0b7a0e1f15926db8cf8a8077a47515
branch: chore/archive-tie-breaker-and-tiles
repository: decision-maker
topic: "Ground rollout Phase 3 of test-plan.md: Risks #5 (cascade/orphans) and #6 (empty dashboard on failed read)"
tags: [research, codebase, dashboard, cascade, smoke, testing]
status: complete
last_updated: 2026-11-27
last_updated_by: Cursor agent
---

# Research: Data lifecycle and dashboard load failure (test-plan Phase 3, Risks #5, #6)

**Date**: 2026-11-27
**Git Commit**: bc7d04f3ee0b7a0e1f15926db8cf8a8077a47515
**Branch**: chore/archive-tie-breaker-and-tiles

## Research Question

For Risks #5 and #6 in `context/foundation/test-plan.md` (primary business focus: #6 — failed read leaves an empty dashboard with no error): where does each failure surface in code, does the planned response guidance hold, what does smoke already assert, what is the cheapest useful test layer (not Playwright e2e), and what setup infrastructure is required before those tests can exist?

## Summary

- **Primary risk #6** (Medium × High): the documented `lessons.md` blank-dashboard bug is **fixed** on the Supabase query-error path. Three branches in `src/pages/dashboard.astro` set `loadErrorMessage = "Could not load your decision"`; `DecisionDashboard.astro` renders a destructive alert and hides tiles/table. Smoke never asserts that path. The cheapest regression layer is a **pure load-result mapper extracted from the page frontmatter + Vitest** (no Docker, no browser). Forcing a live Supabase error in smoke is possible but expensive and brittle; `/dev/dashboard-states` only proves the Alert prop, not the wire from query errors.
- **Co-risk #5** (High × Medium): delete is parent-only in `decisions.ts`; orphans are prevented by `ON DELETE CASCADE` on options/criteria/scores. Smoke already proves the **UI** story (deleted decision’s labels gone; sibling keeps children). Under RLS, orphan rows would be invisible over HTTP, so HTML absence is not a DB orphan proof. Cheapest added signal: **one post-delete SQL (or service-role) count** against local Supabase after the existing smoke delete step. Migration “preserve existing rows” remains a separate, heavier check.
- Neither risk needs Playwright e2e. Hot-spot dirs for #6 (`src/components/dashboard`, `src/pages/dev`) and #5 (`supabase/migrations`, delete API) match where the paths live.

## Detailed Findings

### Risk #6 — failed read → empty dashboard

**Where it passes through code (inspected path):**

1. `src/pages/dashboard.astro:29-127` — SSR frontmatter. When `supabase && user`:
   - decisions select error → `loadErrorMessage` (`38-39`)
   - options or criteria select error → `loadErrorMessage` (`76-77`)
   - scores select error → `loadErrorMessage` (`91-99`)
2. Props pass-through `dashboard.astro:131-146` → `DecisionDashboard`
3. `src/components/dashboard/DecisionDashboard.astro:99-165` — if `loadErrorMessage` truthy, destructive `Alert` with that text; else tiles/table/dialogs

**Behavior that proves protection (user/business, not “code has an if”):**

- After a failed decisions/options/criteria/scores read, the signed-in owner sees the message **“Could not load your decision”** (alert), and does **not** see the decision tiles list / New decision / decision table as if the account were empty-and-fine.
- Separately (already largely covered by smoke): a valid score POST persists and reappears on the next GET (Risk #6’s “score-entry form posts and persists” half).

**Guidance verdict:** “A failed read shows a visible error” **holds** for the three query-error branches in the inspected page. The anti-pattern “smoke passing means the dashboard works” **holds as a warning** — current smoke never hits `loadErrorMessage`. Residual gap: if `createClient()` returns `null`, the `if (supabase && user)` block is skipped and no `loadErrorMessage` is set (`dashboard.astro:29`, `supabase.ts` null branch) — empty shell without that alert. That is a different failure mode from the lessons.md select-error case.

**Cheapest useful test layer:**

| Option | Signal | Cost |
|--------|--------|------|
| Extract pure mapper from frontmatter load results → view flags; unit-test error/success cases | Proves the three error branches set the message and do not leave “happy empty” flags | Low — Vitest already present; **needs a small extract (setup)** |
| Smoke GET `/dev/dashboard-states` Load error section | Proves Alert markup for a hard-coded prop | Very low — does **not** prove `dashboard.astro` wiring |
| Smoke that forces a real Supabase read failure | Proves full SSR wire | High — needs fault injection or bad credentials mid-session |

Recommendation: **setup extract + unit tests** for #6’s load-error mapping; keep score persistence in existing smoke; do not add Playwright.

**lessons.md status:** `lessons.md:34-39` still describes the old blank-dashboard bug; Rule/Applies-to are empty. Current code contradicts that description for select errors. Research does not rewrite lessons; planning may note a docs follow-up.

### Risk #5 — delete cascade / orphans / migrations

**Where it passes through code:**

1. `src/pages/api/decisions.ts:87-109` — delete only the `decisions` row scoped by `id` + `user_id`. No child deletes in the handler.
2. FK cascade (inspected migrations):
   - `options.decision_id` → decisions `on delete cascade` (`20261011183800_create_options_and_criteria.sql:3`)
   - `criteria.decision_id` → decisions `on delete cascade` (same file `:102`)
   - `scores` → options and criteria `on delete cascade` (`20261116232000_create_scores.sql:3-4`)

**Behavior that proves protection:**

- After deleting decision B, decision A’s options/criteria/scores still appear for the owner.
- No rows remain in `options`/`criteria` for B’s id, and no `scores` for those child ids (DB-level). UI label absence alone is insufficient under RLS.

**Existing smoke:** delete of “Which town?” excludes its labels and keeps laptop children (`smoke.mjs` ~771-782). Cross-account delete refused. **Gap:** no DB orphan count; migration preserve-rows untested.

**Cheapest useful test layer:** keep UI smoke; add **one SQL/service-role assertion** after that delete (local Supabase). Do not treat migration text as the test. Full migration-preservation suite is optional/heavier — note as stretch or later.

### Existing test base

- Vitest: `src/lib/weighted-sum.test.ts` only; node env; no Astro page bootstrap.
- Smoke: live HTTP; no DB client; no load-error assertion.
- `/dev/dashboard-states.astro` has a “Load error” preview section (visual sink).

## Response guidance verdicts

| Risk | Plan guidance | Verdict |
|------|---------------|---------|
| #6 | Failed read shows visible error; score form posts and persists; avoid markup-only snapshot | **Holds** with refinement: load-error branch is fixed in page+component; prove with mapper unit tests (or forced SSR failure), not smoke-green alone. Score persistence already in smoke. |
| #5 | Delete removes only that decision’s children; migrations preserve rows; avoid clean-seed-only | **Holds** for cascade intent; smoke covers sibling survival; **orphan proof needs DB count**. Migration preserve-rows not covered by smoke. |

## Test-layer notes for planning

1. **Setup (required for #6 unit path):** extract a pure function (e.g. under `src/lib/`) that, given query outcomes for decisions/options/criteria/scores, returns `{ loadErrorMessage, decisions, showForm, … }` matching the inspected frontmatter rules. `dashboard.astro` becomes a thin caller. Without this extract, Vitest cannot reach the load-error branches.
2. **#6 tests:** Vitest cases for decisions error, options/criteria error, scores error → message set and decisions/showForm not left in a false “empty happy” state; success empty account vs success with rows.
3. **#5 tests:** after smoke’s existing delete step (or a dedicated script), assert `COUNT(*) = 0` for children of the deleted id via `psql`/service role. Prerequisite: Docker + `npx supabase start`.
4. **Cookbook:** fill §6.4 (cascade/schema) and §6.5 (dashboard smoke / load-error pattern).
5. **Do not** add Playwright for these risks.

## Code References

- `src/pages/dashboard.astro:29-127,131-146` — load branches and props
- `src/components/dashboard/DecisionDashboard.astro:99-165` — load-error Alert vs tiles
- `src/lib/supabase.ts` — `createClient` null when env missing
- `src/pages/api/decisions.ts:87-109` — parent-only delete
- `supabase/migrations/20261011183800_create_options_and_criteria.sql:3,102` — options/criteria cascade
- `supabase/migrations/20261116232000_create_scores.sql:3-4` — scores cascade
- `scripts/smoke.mjs` — multi-decision delete UI (~771-782); score persistence; no load-error
- `src/pages/dev/dashboard-states.astro` — Load error preview
- `context/foundation/lessons.md:34-39` — stale blank-dashboard description
- `vitest.config.ts` — unit-only runner

## Architecture Insights

- Defense for #6 is presentation+page logic, not a shared service — extraction is what makes the cheapest test possible.
- Defense for #5 is almost entirely the database; the API trusts CASCADE. Tests that never open Postgres can only prove “looks deleted.”

## Historical Context (from prior changes)

- `testing-ranking-correctness` — Phase 1 unit pattern and cookbook §6.1/§6.2.
- `testing-api-ownership-validation` — Phase 2: extend smoke for ownership/validation; §6.3 filled; Docker still required for smoke green.
- `weighted-ranking` research previously noted load-error contradictions; current page code has the alert path.

## Related Research

- `context/changes/testing-api-ownership-validation/research.md` — Phase 2 harness constraints (smoke vs Vitest).
- `context/changes/testing-ranking-correctness/research.md` — unit layer boundary.

## Open Questions

- Whether to update `lessons.md` now that select-error blank UI is fixed (docs, not blocking tests).
- Exact DB access for orphan counts in CI (service role in smoke job vs `psql` URL from `supabase status`) — planning choice.
- Whether migration-preserve-rows is in Phase 3 scope or deferred (recommend: defer; cascade orphan count + #6 units are enough signal).
