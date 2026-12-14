# Data Lifecycle & Dashboard Failure — Plan Brief

> Full plan: `context/changes/testing-data-lifecycle-dashboard/plan.md`
> Research: `context/changes/testing-data-lifecycle-dashboard/research.md`

## What & Why

Rollout Phase 3 of `context/foundation/test-plan.md`. Primary risk **#6**: a failed dashboard read must show a visible error, not an empty “everything is fine” shell. Co-risk **#5**: deleting a decision must not leave orphan children (DB cascade, not HTML alone).

## Starting Point

Load-error UI is already wired in `dashboard.astro` + `DecisionDashboard`, but the mapping lives in page frontmatter and has **no test**. Smoke covers score persistence and delete UI, not load-error and not DB orphan counts. Vitest is unit-only.

## Desired End State

- Pure load mapper under `src/lib/` with Vitest proving the three query-error branches set `"Could not load your decision"` and hide the happy-empty path.
- Smoke (or a SQL helper it calls) proves zero child rows after decision delete.
- §6.4 / §6.5 cookbook filled. No Playwright.

## Key Decisions Made

| Decision | Choice | Why | Source |
| -------- | ------ | --- | ------ |
| Primary risk | #6 | Highest remaining likelihood; lessons evidence | test-plan + research |
| #6 layer | Extract mapper + unit tests | Cheapest; no Docker/browser | Research |
| Setup phase | Required before #6 tests | Frontmatter is not unit-reachable today | Research |
| #5 layer | UI smoke (exists) + DB orphan count | RLS hides orphans from HTTP | Research |
| Migration preserve-rows | Out of scope this change | Costly; cascade orphan count is enough signal | Research |
| e2e | Not used | Lesson boundary; smoke/unit suffice | test-plan |

## Scope

**In:** mapper extract, #6 unit suite, #5 orphan assertion, cookbook §6.4/§6.5, §3 status.

**Out:** Playwright, migration round-trip suite, rewriting lessons.md (optional follow-up), CI gate wiring (Phase 4).

## Phases at a Glance

| Phase | What it delivers | Behavior asserted |
| ----- | ---------------- | ----------------- |
| 1. Setup — extract load mapper | Pure function + page calls it | Same redirects/props as today (no behavior change) |
| 2. Risk #6 unit tests | Vitest on mapper | Query error → visible-error flags; success empty ≠ load error |
| 3. Risk #5 orphan proof + cookbook | SQL/count after delete; §6.4/§6.5 | Deleted decision has 0 child rows; sibling survives |

**Prerequisites:** Phase 1–2 need only Node/Vitest. Phase 3 needs Docker + local Supabase (same as smoke).
**Estimated effort:** 1–2 sessions.
