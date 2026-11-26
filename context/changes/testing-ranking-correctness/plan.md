# Ranking Correctness Tests Implementation Plan

## Overview

Rollout Phase 1 of `context/foundation/test-plan.md`: bootstrap Vitest and add unit tests for the two pure rules that decide what the user sees as the ranking: `rankOptions` and `tieBreakCandidates` in `src/lib/weighted-sum.ts`. Covers Risks #1 (wrong score or order), #2 (wrong place, tie or partial-score values) and #7 (wrong tie-wheel eligibility). Expected values are hand-computed from PRD rules; none are produced by running the code under test.

## Current State Analysis

- No test runner, 0 test files, no `test` script (`package.json` scripts: dev, build, preview, astro, lint, lint:fix, format, smoke).
- `src/lib/weighted-sum.ts` has no imports and exports `rankOptions` (`:37`) and `tieBreakCandidates` (`:100`).
- The view does not recompute totals or ranks; it derives only the `tie` and `incomplete` badges from `rank` and `missing` (`DecisionTable.astro:42-44, 110-111`). The smoke already asserts the rendered badges against a live server (`scripts/smoke.mjs:344-424`).
- `tsconfig.json` includes `**/*` and ESLint runs `strictTypeChecked` with `projectService`, so test files and the Vitest config are type-checked and linted.
- Vitest 5.1.2 supports Node `^22.12.0 || ^24.0.0` and Vite `^8`; the repo uses Node 22.14.0 (`.nvmrc`) and Vite 8.3.0. `@types/node` is already present transitively.

## Desired End State

`npm test` runs a Vitest suite in under a few seconds with no server, database or network. It fails if the ranking formula, the partial-score rule, the tie ranking or the wheel eligibility rule is broken. `npm run lint`, `npx astro check` and `npm run build` still pass. `AGENTS.md` and `test-plan.md` §6 tell the next contributor how to add a similar test.

### Key Discoveries:

- Pure logic with no imports means a plain `vitest.config.ts` is enough; `getViteConfig` (and the Cloudflare adapter it loads) is not needed (`research.md`, Test-layer notes).
- A missing score contributes nothing to the total (`weighted-sum.ts:31, 70-80`), so a partial option's total equals the sum of its existing weight × score. The distinguishing facts are `missing` and `complete`, not the total. A wrong implementation that fills missing cells with 1 would add the weights; the tests must catch that.
- Within-tie order is input order and documented as meaningless (`weighted-sum.ts:33, 83`): never assert it.
- The rank-skip rule (1, 1, 3) is not stated in the PRD; it is established by the code comment and the smoke (`smoke.mjs:422-424`). Tests label it as accepted behaviour.

## What We're NOT Doing

- Rendered badge assertions or any `.astro` rendering test (the smoke owns them).
- The wheel component, its spin animation or its randomness (test-plan §7).
- API validation, ownership or database tests (rollout Phases 2 and 3).
- A CI step, a pre-commit hook or any change to `.github/workflows/ci.yml` (rollout Phase 4; decided: `npm test` only for now).
- `getViteConfig`, jsdom, coverage thresholds or snapshot tests.
- Testing the defensive paths (unknown ids ignored, duplicate pair last-wins): not user-reachable, not in the PRD.

## Implementation Approach

Three small phases, each landing green on its own: runner first with one trivial test, then the ranking cases, then the eligibility cases plus the docs. Test data is one small fixture family with integer weights 3, 2 and 5 so every expected total is checkable by hand. Tests assert behaviour through the public functions only, build tied expectations as sets, and construct eligibility inputs as literal ranked entries so those expectations are independent of `rankOptions`.

Shared fixture (oracles, hand-computed; criteria Price weight 3, Space weight 2, Safety weight 5):

| Option | Price | Space | Safety | Total | Note |
| ------ | ----- | ----- | ------ | ----- | ---- |
| A | 5 | 4 | 2 | 33 | 15 + 8 + 10 |
| B | 3 | 3 | 5 | 40 | 9 + 6 + 25 |
| C | 1 | 1 | 1 | 10 | 3 + 2 + 5 |
| D | 5 | 5 | 3 | 40 | 15 + 10 + 15, ties B |
| K | 1 | 5 | 4 | 33 | 3 + 10 + 20, ties A |
| G | 1 | 1 | 4 | 25 | complete |
| H | — | — | 5 | 25 | safety only, incomplete (2 missing), ties G |
| I | — | — | — | 0 | no scores while others have scores |

## Phase 1: Bootstrap the runner

### Overview

Install Vitest, add a plain config and an `npm test` script, and prove the toolchain accepts a test file with one trivial passing test.

### Changes Required:

#### 1. Dependency and script

**File**: `package.json` (and `package-lock.json` through npm)

**Intent**: Add `vitest` as a dev dependency and a `test` script that runs the suite once (not watch mode).

**Contract**: `npm test` exits 0 when all tests pass and non-zero on any failure. No other script changes.

#### 2. Runner config

**File**: `vitest.config.ts`

**Intent**: A plain Vitest config for pure-logic tests: node environment, only `src/**/*.test.ts`, and the `@` alias to `./src` so tests can import like the app does.

**Contract**: Uses `defineConfig` from `vitest/config`; does not import `astro/config` or the Cloudflare adapter.

#### 3. Runner smoke test

**File**: `src/lib/weighted-sum.test.ts`

**Intent**: One trivial test that imports `rankOptions` and asserts it returns `null` for no scores, so the import alias, TypeScript and ESLint are exercised before the real cases arrive.

**Contract**: Imports `describe`, `it` and `expect` explicitly from `vitest` (no globals).

### Success Criteria:

#### Automated Verification:

- Tests run and pass: `npm test`
- Lint passes with the new files present: `npm run lint`
- Type check passes: `npx astro check`
- Build still passes: `npm run build`

#### Manual Verification:

- `npm test` finishes in a few seconds and prints one passing test.
- The `package.json` diff adds only `vitest` and the `test` script.

**Implementation Note**: After completing this phase and all automated verification passes, pause here for manual confirmation from the human that the manual testing was successful before proceeding to the next phase.

---

## Phase 2: Ranking and tie tests (Risks #1, #2)

### Overview

Replace the trivial test with the real `rankOptions` suite, using the shared fixture above.

### Changes Required:

#### 1. Ranking suite

**File**: `src/lib/weighted-sum.test.ts`

**Intent**: Prove the score, order, tie and partial-score behaviours from PRD rules. Each test states in its name the behaviour a user would notice if it broke.

**Contract**: Cases, each with a hand-computed expected value from the fixture table:
- single option, single criterion: weight 4 × score 2 gives total 8, rank 1, complete;
- full grid A, B, C: totals 33, 40, 10; order B, A, C; ranks 1, 2, 3; all complete;
- two-way tie at first place B and D: both rank 1 at total 40, asserted as a set, then A rank 3 (accepted skip behaviour, labelled as such in the test name) and C rank 4;
- tie below first place B, A, K: B rank 1; A and K both rank 2 at 33 (set);
- partial option H alone with others unscored: total 25, scored 1, missing 2, complete false (and explicitly not 30, the total if missing were filled with 1);
- incomplete option ties a complete one: G and H both rank 1 at 25; H incomplete, G complete;
- unscored option I among scored ones: total 0, missing 3, complete false, last rank;
- no scores at all returns `null`; empty options and criteria return `null`.
Within-tie order is never asserted. The input arrays are not mutated.

### Success Criteria:

#### Automated Verification:

- Ranking suite passes: `npm test`
- Deliberate break check: weakening the formula (for example treating a missing score as 1) makes at least one test fail, and the file is restored afterwards
- Lint passes: `npm run lint`
- Type check passes: `npx astro check`

#### Manual Verification:

- Reading the test names, a person unfamiliar with the code can tell which user-visible behaviour each protects.
- Every expected total in the file can be rechecked by hand from the fixture table.

**Implementation Note**: After completing this phase and all automated verification passes, pause here for manual confirmation from the human that the manual testing was successful before proceeding to the next phase.

---

## Phase 3: Eligibility tests and docs (Risk #7, cookbook)

### Overview

Add the `tieBreakCandidates` suite and record how to add such tests, so the rollout leaves a usable cookbook.

### Changes Required:

#### 1. Eligibility suite

**File**: `src/lib/weighted-sum.test.ts`

**Intent**: Prove the wheel is offered only for a fully scored first-place group of two or more, and that the function never alters its input.

**Contract**: Eligibility inputs are literal ranked entries written by hand (rank and complete set directly), so expectations do not depend on `rankOptions`. Cases:
- two complete options at rank 1: both ids returned;
- three complete options at rank 1: all three returned;
- a single rank 1 option: empty list;
- a rank 1 group containing an incomplete option: empty list;
- a complete tie below first place only: empty list;
- `null` ranking: empty list;
- empty ranking: empty list;
- the input array and entries are unchanged after the call (frozen input or before/after comparison);
- one end-to-end case through `rankOptions` with the fixture: B and D (both complete, 40) give both ids; G and H (H incomplete) give an empty list.

#### 2. Contributor docs

**File**: `AGENTS.md`

**Intent**: Replace the "no unit test framework yet" statement in the Testing section with the new reality: `npm test` runs Vitest, tests sit beside the unit as `*.test.ts`, and expected values must come from the PRD or a hand calculation, not from the code under test. Add `npm test` to the pre-finish checks.

**Contract**: Edit only outside the `10x-cli` marker block; keep every other rule unchanged.

#### 3. Cookbook

**File**: `context/foundation/test-plan.md`

**Intent**: Fill §6.1 (ranking and scoring unit test) and §6.2 (tie-wheel eligibility unit test) with location, naming, reference test, run command and the oracle rule; update the §3 Phase 1 row and the "Last updated" line; mark the unit-tests row in §5 as wired locally (CI wiring remains Phase 4).

**Contract**: Edit §3 Status and Change-folder cells only for Phase 1, §6.1, §6.2, §5 one row and the header date. No file anchors in §1 or §2.

### Success Criteria:

#### Automated Verification:

- Full suite passes: `npm test`
- Deliberate break check: changing the eligibility rule (for example accepting an incomplete first-place member) makes at least one test fail, and the file is restored afterwards
- Lint passes: `npm run lint`
- Type check passes: `npx astro check`
- Build passes: `npm run build`

#### Manual Verification:

- `AGENTS.md` Testing section names `npm test`, the file convention and the oracle rule.
- `test-plan.md` §6.1 and §6.2 name a real reference test path and the exact run command.

**Implementation Note**: After completing this phase and all automated verification passes, pause here for manual confirmation from the human that the manual testing was successful before proceeding.

---

## Testing Strategy

### Unit Tests:

- `rankOptions`: totals, order, ranks, ties, partial scores, unscored options, `null`.
- `tieBreakCandidates`: eligibility rule and non-mutation.
- Key edge cases: ties at and below first place, an incomplete option tying a complete one, a missing score not counted as a filled value.

### Integration Tests:

- None in this change. The existing smoke remains the rendered-output check.

### Manual Testing Steps:

1. Run `npm test` and read the output.
2. Temporarily break the formula or the eligibility rule and confirm a test fails; restore it.
3. Recheck two expected totals from the fixture table by hand.

## Performance Considerations

None. The suite is pure functions and runs in seconds.

## Migration Notes

Not applicable. No data, schema or runtime behaviour changes.

## References

- Related research: `context/changes/testing-ranking-correctness/research.md`
- Test plan: `context/foundation/test-plan.md` (§2 Risks #1, #2, #7; §3 Phase 1; §6.1, §6.2)
- Logic under test: `src/lib/weighted-sum.ts:37-107`
- Existing rendered-output assertions: `scripts/smoke.mjs:332-513`

## Progress

> Convention: `- [ ]` pending, `- [x]` done. Append ` — <commit sha>` when a step lands. Do not rename step titles. See `references/progress-format.md`.

### Phase 1: Bootstrap the runner

#### Automated

- [x] 1.1 Tests run and pass: `npm test` — d1043a3
- [x] 1.2 Lint passes with the new files present: `npm run lint` — d1043a3
- [x] 1.3 Type check passes: `npx astro check` — d1043a3
- [x] 1.4 Build still passes: `npm run build` — d1043a3

#### Manual

- [x] 1.5 `npm test` finishes in a few seconds and prints one passing test — d1043a3
- [x] 1.6 The `package.json` diff adds only `vitest` and the `test` script — d1043a3

### Phase 2: Ranking and tie tests (Risks #1, #2)

#### Automated

- [x] 2.1 Ranking suite passes: `npm test` — b6d38a1
- [x] 2.2 Deliberate break check: weakening the formula (for example treating a missing score as 1) makes at least one test fail, and the file is restored afterwards — b6d38a1
- [x] 2.3 Lint passes: `npm run lint` — b6d38a1
- [x] 2.4 Type check passes: `npx astro check` — b6d38a1

#### Manual

- [x] 2.5 Reading the test names, a person unfamiliar with the code can tell which user-visible behaviour each protects — b6d38a1
- [x] 2.6 Every expected total in the file can be rechecked by hand from the fixture table — b6d38a1

### Phase 3: Eligibility tests and docs (Risk #7, cookbook)

#### Automated

- [x] 3.1 Full suite passes: `npm test` — 645842b
- [x] 3.2 Deliberate break check: changing the eligibility rule (for example accepting an incomplete first-place member) makes at least one test fail, and the file is restored afterwards — 645842b
- [x] 3.3 Lint passes: `npm run lint` — 645842b
- [x] 3.4 Type check passes: `npx astro check` — 645842b
- [x] 3.5 Build passes: `npm run build` — 645842b

#### Manual

- [x] 3.6 `AGENTS.md` Testing section names `npm test`, the file convention and the oracle rule — 645842b
- [x] 3.7 `test-plan.md` §6.1 and §6.2 name a real reference test path and the exact run command — 645842b
