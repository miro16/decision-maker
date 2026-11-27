---
date: 2026-11-27T01:05:00+01:00
researcher: Cursor agent
git_commit: bc7d04f3ee0b7a0e1f15926db8cf8a8077a47515
branch: chore/archive-tie-breaker-and-tiles
repository: decision-maker
topic: "Ground rollout Phase 4 of test-plan.md: wire unit + integration as required CI gates"
tags: [research, ci, quality-gates, vitest, smoke, testing]
status: complete
last_updated: 2026-11-27
last_updated_by: Cursor agent
---

# Research: Quality-gates wiring (test-plan Phase 4)

**Date**: 2026-11-27
**Git Commit**: bc7d04f3ee0b7a0e1f15926db8cf8a8077a47515
**Branch**: chore/archive-tie-breaker-and-tiles

## Research Question

For Phase 4 of `context/foundation/test-plan.md`: which quality gates named in §5 are already enforced in CI vs only named, how does the smoke job boot local Supabase today, and what is the cheapest way to make `npm test` and the local-Supabase integration/smoke path required CI gates without inventing new product tests or rewriting workflows from scratch?

## Summary

- **Challenge holds:** CI can be green today while `npm test` never runs. Lint, typecheck, build, and smoke are wired; the unit suite is local-only. “CI already green” does **not** mean unit or orphan-hardened integration are gated.
- **Job graph (inspected `ci.yml`):** three jobs — `ci` (lint / `astro check` / build), `smoke` (Supabase CLI 2.117.0 → local stack → preview → `npm run smoke`), `deploy` (needs both, push to `main` only). Triggers are already `main` for push and pull_request.
- **Cheapest wiring:** (1) add `npm test` as a step on the existing `ci` job; (2) in the `smoke` job, also export `SERVICE_ROLE_KEY` (and keep `API_URL`) from `supabase status` onto the smoke step so the Phase 3 orphan count does not depend on spawning `npx` inside the runner; (3) refresh §5 “wired” wording and the stale AGENTS “master / CI will not run” note. No second Vitest HTTP suite; no new product assertions.

## Detailed Findings

### Current CI job graph

Inspected path: `.github/workflows/ci.yml` (only workflow under `.github/workflows/`).

| Job | Steps (inspected) | Role |
|-----|-------------------|------|
| `ci` | checkout, Node 22, `npm ci`, `astro sync`, `npm run lint`, `npx astro check`, `npm run build` (secrets `SUPABASE_URL`/`SUPABASE_KEY`) | static + build |
| `smoke` | checkout, Node 22, supabase CLI 2.117.0, `npm ci`, `supabase start` (excluded services), write `.env`/`.dev.vars` from `API_URL`+`ANON_KEY` only, build, preview on 4321, `npm run smoke`, always `supabase stop` | live auth + HTTP integration via smoke |
| `deploy` | needs `[ci, smoke]`; push to `main` only; build + `wrangler deploy` | production |

Package scripts: `test` → `vitest run`, `smoke` → `node scripts/smoke.mjs` (`package.json:13-14`).

### §5 gates: wired vs named only

| Gate (§5) | Verdict on inspected CI |
|-----------|-------------------------|
| lint + typecheck | **Wired** — `ci` job |
| build | **Wired** — `ci` job |
| auth-flow smoke | **Wired** — `smoke` job |
| unit (`npm test`) | **Not in CI** — Phase 4 target; AGENTS still says unit tests do not run in CI |
| integration (local Supabase) | **Cases already execute inside smoke** (Phase 2/3 ownership, validation, orphan step). §5 still labels “CI wiring in Phase 4” — meaning make the requirement explicit / harden env, not invent a parallel suite |
| smoke extension (dashboard Phase 3) | **Runs in same smoke job** when the script includes those steps |
| dashboard literals scan | **Pre-commit only** (`.husky/pre-commit` → `scan-dashboard-literals.mjs`) — not a CI step |
| post-edit hook | **Recommended, not implemented** (no Cursor hooks config found) |
| multimodal visual | **Optional, absent** |

### How smoke boots Supabase today

On the inspected smoke job (`ci.yml:39-55`):

1. `supabase start` with a fixed exclude list (studio, imgproxy, mailpit, edge-runtime, logflare, vector, realtime, storage-api, postgres-meta, supavisor).
2. `supabase status -o env | grep '^(API_URL|ANON_KEY)='` → `supabase.env`.
3. Write `.env` / `.dev.vars` with those two values only.
4. Build, preview, `BASE_URL=http://localhost:4321 npm run smoke`.

**Gap for Phase 3 orphan step:** `scripts/smoke.mjs` `localSupabaseAdmin()` prefers `SUPABASE_SERVICE_ROLE_KEY` / `SERVICE_ROLE_KEY`, else shells out to `npx supabase status -o env`. CI does **not** export the service role into the smoke step env. The status fallback can work while the CLI and stack are still up, but it is fragile (and was ENOENT on Windows without `npx.cmd`). Exporting `SERVICE_ROLE_KEY` in the smoke job is the cheap harden.

### Local gates (outside CI)

- `.husky/pre-commit`: `npx lint-staged && node scripts/scan-dashboard-literals.mjs` — no `npm test`.
- lint-staged: eslint --fix / prettier on globs (`package.json:62-69`).
- No agent post-edit hook implemented for §5’s recommended row.

### Doc contradictions

- `AGENTS.md` Commits & CI claims the workflow triggers only on `master` and CI will not run until changed — **contradicted** by `ci.yml:4-7` (`main` for push and PR).
- test-plan §4 still says local Supabase for integration is “none yet — see Phase 2” in one stack cell — stale relative to Phases 2–3 complete; Phase 4 should refresh that note when updating §5.

### Response-guidance verdict

| Claim to verify | Verdict |
|-----------------|---------|
| Prove `npm test` and local-Supabase smoke/integration run as required CI gates | **Actionable:** add `npm test` to `ci`; treat existing `smoke` job as the integration gate; optionally export service role for orphan reliability |
| Challenge “CI already green means tests are gated” | **Holds** — green CI today skips the unit suite entirely |
| Avoid inventing new product tests / rewriting workflows from scratch | **Holds as constraint** — extend the two existing jobs; do not add Playwright or a second HTTP runner |

## Test-layer / planning notes

1. **Must do:** `run: npm test` on `ci` (after install; order relative to lint/check is a planning choice — after check / before build is fine).
2. **Should do:** smoke job greps `SERVICE_ROLE_KEY` (and uses it in the smoke step env) alongside anon keys.
3. **Docs:** flip §5 unit + integration rows to required/wired; fix AGENTS master→main; refresh §4 stack “none yet” line; optional §6 note for “how CI runs tests.”
4. **Out of scope:** new product tests, post-edit hook implementation, multimodal review, literals scan in CI (pre-commit already covers it), deploy job changes.

## Code References

- `.github/workflows/ci.yml:1-76` — full job graph
- `package.json:5-14,62-69` — scripts and lint-staged
- `.husky/pre-commit:1` — local hook
- `scripts/smoke.mjs` — `localSupabaseAdmin` / orphan count (service-role REST)
- `context/foundation/test-plan.md` §4–§5
- `AGENTS.md` Testing + Commits & CI

## Architecture Insights

- Integration signal for ownership/validation/cascade already rides **smoke + local Supabase**, not Vitest. Phase 4 is a **gating** change, not a test-authoring change.
- Unit signal is Vitest-only and currently ungated in CI — the largest hole relative to §5.

## Historical Context (from prior changes)

- Phase 1 shipped `npm test` locally; deferred CI to Phase 4.
- Phase 2–3 extended smoke; Phase 3 orphan check needs service role; CI workflow edits deferred here.
- `testing-quality-gates-wiring` change folder opened for this phase.

## Related Research

- `context/changes/testing-api-ownership-validation/research.md` — smoke as integration harness
- `context/changes/testing-data-lifecycle-dashboard/research.md` — orphan / service-role open choice

## Open Questions

- Whether `npm test` should also run on a PR-only path vs every push (default: same as lint on `ci`).
- Whether to fail the smoke job closed if `SERVICE_ROLE_KEY` is missing rather than relying on status spawn (recommend: export key; keep fail-closed in the script).
- Whether AGENTS “Commits & CI” fix lands in this change (recommend: yes, same Phase 4 docs touch).
