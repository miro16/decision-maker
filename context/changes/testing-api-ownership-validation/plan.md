# API Ownership & Validation Tests — Implementation Plan

## Overview

Extend the existing smoke harness so Risks #3 and #4 cover the gaps research named: cross-account option/criterion update and delete by child id, criterion duplicate name, weight 0 / non-numeric, and the criteria 20-cap. Document the pattern in test-plan §6.3 and correct Risk #4’s failure-shape guidance.

## Current State Analysis

`scripts/smoke.mjs` already runs two real accounts against a live Astro + Supabase stack and asserts most ownership and validation paths. Failures are `302` redirects with `?error=` (`src/lib/dashboard-url.ts`). Vitest (`npm test`) is node-only unit tests and must not absorb these cases. Docker + local Supabase are required to run smoke; the script does not start them.

## Desired End State

New smoke steps pin the named gaps. Owner data is unchanged after rejected cross-account and invalid writes. Contributors add similar cases by following §6.3. CI still wires the integration gate in Phase 4.

### Key Discoveries:

- Smoke helpers `request`, `child`, `errorAt`, `exactError`, `hiddenIdAfter` are enough; keep cases in the linear `steps` array (`scripts/smoke.mjs`).
- Cross-account child writes with the owner’s `decision_id` fail at the decision ownership gate with `Create a decision first` (same as create Intruder).
- Decision 20-cap is app-only; options/criteria caps are DB triggers — criteria cap must hit the insert path.

## What We're NOT Doing

- A second Vitest or HTTP integration suite
- Mocking Supabase, RLS, or auth cookies
- Title length >200, negative/float scores
- Same-user silent success when a child id does not match the decision
- CI workflow changes (Phase 4)

## Implementation Approach

Insert ownership steps while MacBook / Price still exist; insert criterion validation next to the existing option-duplicate and weight-9 steps; insert criteria 20-cap next to the options 20-cap block. Then fill cookbook and AGENTS.

## Phase 1: Ownership and validation gaps in smoke

### Overview

Add the missing Risk #3 and #4 assertions to `scripts/smoke.mjs`.

### Changes Required:

#### 1. Smoke gap cases

**File**: `scripts/smoke.mjs`

**Intent**: Prove another account cannot update or delete the owner’s option or criterion by scraped child id; prove criterion duplicate name, weight 0 / non-numeric, and the 21st criterion are rejected with no write.

**Contract**: Reuse `otherJar`, `hiddenIdAfter`, `child`, `errorAt`, `exactError`. Cross-account child writes expect `exactError("Create a decision first")` then an owner dashboard check. Criterion validation uses `errorAt()` plus `bodyExcludes`. Criteria fill `W03`–`W20` after Price/Battery, then reject `W21`.

### Success Criteria:

#### Automated Verification:

- Smoke passes against local Supabase + preview/dev: `npm run smoke`
- Lint still passes: `npm run lint`

#### Manual Verification:

- Docker Desktop was running and `npx supabase start` succeeded before the smoke run
- A deliberate break (e.g. skip the other-account decision filter) turns the new child-id steps red

**Implementation Note**: Pause for smoke green before docs phase if the run fails.

---

## Phase 2: Cookbook and guidance

### Overview

Record how to add the next ownership/validation case and correct the frozen Risk #4 response shape.

### Changes Required:

#### 1. Test-plan cookbook and guidance

**File**: `context/foundation/test-plan.md`

**Intent**: Fill §6.3, backport Risk #4 “clean 4xx” → error redirect with no write, mark §3 Phase 2 through implementing/complete as artifacts land.

**Contract**: §6.3 names `scripts/smoke.mjs`, jar/`errorAt`/`exactError` pattern, Docker prerequisite, Phase 4 CI exclusion.

#### 2. AGENTS Testing note

**File**: `AGENTS.md`

**Intent**: Point agents at smoke for ownership/validation and state the redirect failure shape.

**Contract**: Testing section mentions `npm run smoke`, two jars, real RLS, `302` + `?error=`.

### Success Criteria:

#### Automated Verification:

- §6.3 is no longer `TBD`
- Risk #4 guidance no longer says “clean 4xx”

#### Manual Verification:

- A new contributor can add one ownership case by reading §6.3 alone

---

## Testing Strategy

### Integration Tests:

- Live-server smoke only; no unit coverage of these paths

### Manual Testing Steps:

1. Start Docker Desktop and `npx supabase start`
2. Configure env, run the app, then `npm run smoke`
3. Confirm new steps pass in the smoke log

## Performance Considerations

Smoke grows linearly; criteria fill adds 18 creates — acceptable for this harness.

## Migration Notes

None — test and docs only.

## References

- `context/changes/testing-api-ownership-validation/research.md`
- `context/foundation/test-plan.md` §2 Risks #3/#4, §3 Phase 2, §6.3
- `scripts/smoke.mjs`
- `context/changes/testing-ranking-correctness/plan.md` (Phase 1 pattern)

## Progress

### Phase 1: Ownership and validation gaps in smoke

#### Automated

- [x] 1.1 Smoke gap cases added and `npm run smoke` intended to cover them
- [x] 1.2 Lint passes: `npm run lint`

#### Manual

- [x] 1.3 Docker + Supabase were up for a green smoke run
- [x] 1.4 Deliberate-break check on a new child-id step (optional if smoke already green)

### Phase 2: Cookbook and guidance

#### Automated

- [x] 2.1 §6.3 filled; Risk #4 guidance corrected
- [x] 2.2 `AGENTS.md` Testing updated

#### Manual

- [x] 2.3 §6.3 alone describes how to add the next case
