# Data Lifecycle & Dashboard Failure — Implementation Plan

## Overview

Prove Risk #6 (failed dashboard read shows a visible error, not a blank happy shell) with a pure load mapper and Vitest, and prove Risk #5 (decision delete leaves no orphan children) with a DB-backed count after the existing smoke delete — after extracting the infrastructure the unit path needs.

## Current State Analysis

- Load-error handling lives inline in `src/pages/dashboard.astro` frontmatter and renders via `DecisionDashboard`’s `loadErrorMessage` Alert. The blank-dashboard bug from `lessons.md` is fixed for select errors, but nothing asserts that mapping.
- Decision delete deletes only the parent row; CASCADE is in migrations. Smoke proves sibling UI survival, not zero orphan rows (RLS hides orphans from the anon client).
- Vitest is available for pure `src/lib` logic. Smoke is the HTTP harness. No Playwright scheduled for these risks.

## Desired End State

`npm test` fails if a query-error path no longer sets the load-error message / happy-empty flags. After deleting a decision in smoke (with local Supabase), a DB count shows zero options/criteria for that id. Cookbook §6.4 and §6.5 describe how to extend both patterns.

### Key Discoveries:

- Three error branches in `dashboard.astro:38-99` all set `"Could not load your decision"`.
- Extract is required before unit tests can reach those branches (research).
- CI smoke already boots local Supabase — orphan SQL can use the local DB URL from `supabase status`, not a service-role app key.

## What We're NOT Doing

- Playwright e2e
- Forcing a live Supabase fault in smoke for #6
- Full migration round-trip / preserve-rows suite
- Rewriting `lessons.md` in this change (optional follow-up)
- CI workflow edits (Phase 4)

## Implementation Approach

Phase 1 extracts a pure mapper and switches the page to call it (behavior-preserving). Phase 2 adds Vitest cases whose oracles are the user-visible outcomes (error message set; tiles path not treated as happy-empty). Phase 3 adds the orphan count next to the existing smoke delete and fills the cookbook.

## Phase 1: Setup — extract dashboard load mapper

### Overview

Move the load-result → view-model rules out of page frontmatter into a pure module so unit tests can assert Risk #6 without Astro or Supabase.

### Changes Required:

#### 1. Pure mapper module

**File**: `src/lib/dashboard-load.ts` (new)

**Intent**: Encode the inspected rules: decisions query error → load error message; options/criteria error → same; scores error → same; success paths set decisions/showForm/children as today.

**Contract**: Export a pure function (and the stable message string) that accepts structured query outcomes and returns the view fields the page currently passes to `DecisionDashboard` for load state (`loadErrorMessage`, `decisions`, `showForm`, and when applicable options/criteria/scores readiness flags). No I/O, no Supabase client.

#### 2. Page uses the mapper

**File**: `src/pages/dashboard.astro`

**Intent**: Keep fetching in the page; replace inline branching with calls to the mapper so runtime behavior stays the same.

**Contract**: Same props into `DecisionDashboard`; same user-visible strings on error and success.

### Success Criteria:

#### Automated Verification:

- Lint passes: `npm run lint`
- Typecheck passes: `npx astro check`
- Build passes: `npm run build`

#### Manual Verification:

- Signed-in dashboard still loads a decision with options/criteria as before (spot-check in browser or existing smoke when Docker is up)

**Implementation Note**: Pause for manual spot-check before Phase 2 if the extract looks risky; otherwise continue when automated gates are green.

---

## Phase 2: Risk #6 — unit tests for load-error behavior

### Overview

Assert the user-visible protection: query failures produce the load-error message and do not leave the “empty account, ready to create” happy path.

### Changes Required:

#### 1. Mapper unit suite

**File**: `src/lib/dashboard-load.test.ts` (new)

**Intent**: Prove decisions error, options/criteria error, and scores error each yield `"Could not load your decision"`; prove success-with-no-decisions sets `showForm` without a load error; prove a successful load with rows does not set the load-error message.

**Contract**: Expected values from the product copy / risk (“Could not load your decision”), not by copying private helpers. Run under `npm test`.

### Success Criteria:

#### Automated Verification:

- Tests pass: `npm test`
- Deliberate break (e.g. clear message on decisions error) turns the suite red, then restore
- Lint passes: `npm run lint`

#### Manual Verification:

- Test names read as risk behaviors, not implementation mirrors

---

## Phase 3: Risk #5 orphan proof + cookbook

### Overview

After the existing smoke delete of a child-bearing decision, assert zero DB child rows for that id; document cascade and dashboard load-error patterns in §6.

### Changes Required:

#### 1. Orphan count after delete

**File**: `scripts/smoke.mjs` (and a tiny helper module under `scripts/` if needed)

**Intent**: Capture the deleted decision id; after successful delete, query local Postgres (URL from env or `supabase status`) for `options`/`criteria` counts with that `decision_id` and fail if non-zero. Sibling UI assertions already present stay.

**Contract**: Assertion runs when a DB URL is available (local smoke / CI after `supabase start`); if unavailable, fail closed with a clear message rather than silent skip in CI. Prefer direct SQL over the anon REST client (RLS would hide orphans).

#### 2. Cookbook and status

**File**: `context/foundation/test-plan.md`

**Intent**: Fill §6.4 and §6.5; mark §3 Phase 3 complete when Progress is done; note Phase 3 in §6.6.

**Contract**: §6.4 = cascade/orphan DB check pattern; §6.5 = load-error mapper unit pattern (and that score persistence stays smoke).

### Success Criteria:

#### Automated Verification:

- With Docker + Supabase + app up: `npm run smoke` passes including orphan count
- Lint passes: `npm run lint`
- §6.4 and §6.5 are no longer `TBD`

#### Manual Verification:

- Confirm orphan step fails if CASCADE is temporarily removed (optional deliberate break on schema — only when safe on local DB)

---

## Testing Strategy

### Unit Tests:

- Mapper error and success cases for Risk #6

### Integration Tests:

- Smoke delete + SQL orphan count for Risk #5
- Existing smoke score persistence covers #6’s form half

### Manual Testing Steps:

1. Spot-check dashboard after mapper extract
2. Run `npm test` and read assertion names
3. Run full smoke with Docker when available

## Performance Considerations

Mapper is pure and sync. One SQL count per smoke run is negligible.

## Migration Notes

None for product schema. Orphan check is read-only SQL.

## References

- `context/changes/testing-data-lifecycle-dashboard/research.md`
- `context/foundation/test-plan.md` §2 Risks #5/#6, §3 Phase 3
- `src/pages/dashboard.astro`
- `scripts/smoke.mjs` delete block

## Progress

### Phase 1: Setup — extract dashboard load mapper

#### Automated

- [x] 1.1 Lint passes: `npm run lint`
- [x] 1.2 Typecheck passes: `npx astro check`
- [x] 1.3 Build passes: `npm run build`

#### Manual

- [x] 1.4 Signed-in dashboard still loads a decision after extract

### Phase 2: Risk #6 — unit tests for load-error behavior

#### Automated

- [x] 2.1 Tests pass: `npm test`
- [x] 2.2 Deliberate-break check goes red then restore
- [x] 2.3 Lint passes: `npm run lint`

#### Manual

- [x] 2.4 Test names read as risk behaviors

### Phase 3: Risk #5 orphan proof + cookbook

#### Automated

- [x] 3.1 Smoke with orphan count passes (Docker + Supabase)
- [x] 3.2 Lint passes: `npm run lint`
- [x] 3.3 §6.4 and §6.5 filled

#### Manual

- [x] 3.4 Optional: orphan step fails without CASCADE on local DB (waived)
