# Quality Gates Wiring — Implementation Plan

## Overview

Wire the remaining §5 quality gates into the existing GitHub Actions workflow: run `npm test` on the `ci` job, export `SERVICE_ROLE_KEY` for the smoke orphan check, and update docs so “required/wired” matches reality.

## Current State Analysis

- `ci` job runs lint, `astro check`, and build — not `npm test`.
- `smoke` job boots local Supabase and runs `scripts/smoke.mjs`, which already includes Phase 2–3 integration cases; it writes only anon keys into `.env` and does not pass `SERVICE_ROLE_KEY` into the smoke step.
- Triggers are already `main`; AGENTS still claims `master` / CI inactive.
- test-plan §4 still says local Supabase for integration is “none yet”; §5 still defers unit CI and integration wiring to Phase 4.

## Desired End State

CI on `main` (push and PR) requires a green unit suite and a smoke run that can resolve the service role from env. §5 marks unit and integration gates as required and wired. AGENTS no longer says CI will not run.

### Key Discoveries:

- Cheapest path is extend `.github/workflows/ci.yml` jobs, not invent a new workflow (`research.md`).
- Integration signal already rides smoke; Phase 4 is gating/docs, not new product tests.
- Orphan helper prefers env keys, then `supabase status` (`scripts/smoke.mjs`).

## What We're NOT Doing

- New product test assertions
- A second Vitest HTTP / integration suite
- Playwright or multimodal gates
- Post-edit agent hook
- Moving literals scan into CI
- Changing the deploy job
- Rewriting the workflow from scratch

## Implementation Approach

Three small phases: unit step → smoke env harden → docs. Each phase asserts a concrete gate behavior.

## Phase 1: Wire `npm test` into the `ci` job

### Overview

Make the unit suite a required CI step so a red Vitest run fails the PR.

### Changes Required:

#### 1. CI unit step

**File**: `.github/workflows/ci.yml`

**Intent**: Run the existing `npm test` script on every `ci` job so ranking/load-mapper regressions cannot merge while CI is green.

**Contract**: Add a step `run: npm test` after `npx astro check` and before `npm run build` on the `ci` job. No new secrets. Same Node/setup as today.

### Success Criteria:

#### Automated Verification:

- Workflow file contains a `ci` job step that runs `npm test`
- Local suite still passes: `npm test`
- Lint passes: `npm run lint`

#### Manual Verification:

- Diff shows the new step only on the `ci` job (not a new job)

---

## Phase 2: Harden smoke service-role env

### Overview

Give the orphan count a stable service-role credential in CI instead of relying on spawning `npx` during the smoke run.

### Changes Required:

#### 1. Export service role for smoke

**File**: `.github/workflows/ci.yml`

**Intent**: Capture `SERVICE_ROLE_KEY` (and keep `API_URL` / anon) from `supabase status -o env` and pass them into the smoke step environment so `localSupabaseAdmin()` uses env first.

**Contract**: Extend the grep/write that builds smoke env so `SERVICE_ROLE_KEY` (and `API_URL` if not already present as `SUPABASE_URL`) reach the `npm run smoke` step. Keep writing anon keys into `.env`/`.dev.vars` for the app build/preview. Do not put the service role into app `.dev.vars` unless required for the smoke process env alone.

### Success Criteria:

#### Automated Verification:

- Smoke job definition exports `SERVICE_ROLE_KEY` (or equivalent) to the smoke step
- Lint passes: `npm run lint`

#### Manual Verification:

- Reading the smoke job, orphan path no longer depends solely on an in-step `npx supabase status` for CI

---

## Phase 3: Docs — §5, §4, AGENTS

### Overview

Align the quality-contract docs with the wired gates and fix the stale branch note.

### Changes Required:

#### 1. Test plan gates and stack

**File**: `context/foundation/test-plan.md`

**Intent**: Mark unit and integration gates as required/wired after Phase 4; refresh §4 local-Supabase “none yet” note; set §3 Phase 4 to complete when Progress is done; optional one-line §6.6 note on CI.

**Contract**: §5 rows for `npm test` and integration/smoke no longer say “CI in Phase 4” as future work. §4 stack cell reflects CI smoke + Vitest.

#### 2. AGENTS CI note

**File**: `AGENTS.md`

**Intent**: Remove the false “triggers only on master / CI will not run” claim; state that CI runs on `main` and includes `npm test` plus smoke.

**Contract**: Commits & CI (and Testing if it still says units are not in CI) match `ci.yml`.

### Success Criteria:

#### Automated Verification:

- §5 no longer defers unit CI to a future phase
- AGENTS does not claim the workflow only triggers on `master`

#### Manual Verification:

- A reader of AGENTS + §5 can name which job runs units and which runs smoke

---

## Testing Strategy

### Unit Tests:

- No new unit tests; existing suite becomes the gate

### Integration Tests:

- No new smoke cases; env harden only

### Manual Testing Steps:

1. Review `ci.yml` diff for the two job edits
2. Confirm docs match the workflow

## Performance Considerations

`npm test` adds a few seconds to the `ci` job on the inspected suite size.

## Migration Notes

None.

## References

- `context/changes/testing-quality-gates-wiring/research.md`
- `.github/workflows/ci.yml`
- `context/foundation/test-plan.md` §4–§5
- `AGENTS.md`

## Progress

### Phase 1: Wire `npm test` into the `ci` job

#### Automated

- [x] 1.1 Workflow `ci` job runs `npm test` — d6acfaf
- [x] 1.2 Local suite passes: `npm test` — d6acfaf
- [x] 1.3 Lint passes: `npm run lint` — d6acfaf

#### Manual

- [x] 1.4 Diff shows the new step only on the `ci` job — d6acfaf

### Phase 2: Harden smoke service-role env

#### Automated

- [x] 2.1 Smoke job exports `SERVICE_ROLE_KEY` to the smoke step — d8ff825
- [x] 2.2 Lint passes: `npm run lint` — d8ff825

#### Manual

- [x] 2.3 Smoke job no longer relies solely on in-step `npx supabase status` for CI orphan auth — d8ff825

### Phase 3: Docs — §5, §4, AGENTS

#### Automated

- [x] 3.1 §5 no longer defers unit CI to a future phase — 773babf
- [x] 3.2 AGENTS does not claim the workflow only triggers on `master` — 773babf

#### Manual

- [x] 3.3 Reader can name which job runs units and which runs smoke — 773babf
