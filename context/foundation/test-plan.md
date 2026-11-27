# Test Plan

> Phased test rollout for this project. Strategy is frozen at the top
> (§1–§5); cookbook patterns at the bottom (§6) fill in as phases ship.
> Read before writing any new test.
>
> Refresh: re-run `/10x-test-plan --refresh` when stale (see §8).
>
> Last updated: 2026-11-27

## 1. Strategy

Tests follow three non-negotiable principles for this project:

1. **Cost × signal.** The cheapest test that gives a real signal for the
   risk wins. Do not promote to e2e because e2e "feels safer." Do not put a
   vision model on top of a deterministic visual diff that already catches
   the regression.
2. **User concerns are first-class evidence.** Risks anchored in "<the
   team is worried about X, and the failure would surface somewhere in
   <area>>" carry the same weight as PRD lines or hot-spot data.
3. **Risks are scenarios, not code locations.** This plan documents *what
   could fail* and *why we believe it's likely* — drawn from documents,
   interview, and codebase *signal* (churn, structure, test base). It does
   NOT claim to know which line owns the failure. That knowledge is
   produced by `/10x-research` during each rollout phase. If the plan and
   research disagree about where the failure lives, research is the
   ground truth.

Hot-spot scope used for likelihood weighting: `src/`, `supabase/migrations/`,
`scripts/` (16 commits in the last 30 days; churn is mostly UI, so logic-risk
likelihood rests on the interview, not on churn).

Test-base profile at time of writing: `none` — no runner config, 0 test files;
the only automated check is the auth-flow smoke script run in CI.

Oracle rule: every expected value in a test comes from the PRD, the risk
description, or a hand calculation — never copied from the code under test.

## 2. Risk Map

The top failure scenarios this project must protect against, ordered by
risk = impact × likelihood. Risks are failure scenarios in user / business
terms, not test names. The Source column cites the *evidence that surfaced
this risk* — never a specific file as "where the failure lives" (that is
research's job, see §1 principle #3).

| # | Risk (failure scenario) | Impact | Likelihood | Source (evidence — not anchor) |
|---|-------------------------|--------|------------|--------------------------------|
| 1 | The ranking shows a wrong score or order, and the user trusts it | High | High | interview Q1, Q3; PRD US-01 and Business Logic (weight × score, integers 1–5); roadmap S-03 risk; hot-spot dirs `src/lib` (3 commits/30d), `src/pages/api` (5 commits/30d) |
| 2 | A tie or partial-score case shows the wrong place or tie marker (missing score counted as 0, tied options split, incomplete option unmarked) | High | High | interview Q2 (already burned); PRD US-01 addendum 2026-11-16 |
| 3 | A user sees or changes another account's decision, options, criteria or scores | High | Medium | PRD guardrails and FR-008; AGENTS hard rule (RLS on every table); roadmap S-06 risk; hot-spot dirs `supabase/migrations` (2 commits/30d), `src/pages/api` (5 commits/30d) |
| 4 | The server accepts out-of-range or malformed input (score or weight outside 1–5, duplicate criterion names, over the 20 cap) and the ranking is silently corrupted | High | Medium | PRD Business Logic rules; interview Q1, Q3; hot-spot dir `src/pages/api` (5 commits/30d) |
| 5 | Deleting or renaming a decision removes the wrong data or leaves orphaned rows, or a schema change corrupts existing decisions | High | Medium | roadmap S-06 risk (migration and cascade delete); PRD FR-009; hot-spot dir `supabase/migrations` (2 commits/30d) |
| 6 | A view change or failed read leaves the dashboard empty or without score entry, with no error, and the user believes the decision is saved | Medium | High | `lessons.md` (load failure shows an empty dashboard); hot-spot dirs `src/components/dashboard` (17 commits/30d), `src/pages/dev` (7 commits/30d); roadmap S-07 and S-08 risks |
| 7 | The tie wheel is offered when it should not be (not first place, not fully scored) or changes the ranking data | Medium | Medium | PRD US-03 and FR-012; roadmap S-05 risk; hot-spot dir `src/components/tie-breaker` (2 commits/30d) |

Abuse lens: access control and untrusted input are covered by #3 and #4.
Secret leakage and resource abuse have no live surface until S-04 (AI
suggestions) ships; revisit them in a refresh at that point.

### Risk Response Guidance

| Risk | What would prove protection | Must challenge | Context `/10x-research` must ground | Likely cheapest layer | Anti-pattern to avoid |
|------|-----------------------------|----------------|--------------------------------------|-----------------------|-----------------------|
| #1 | Hand-computed PRD examples (weights × scores) give the exact expected score and order | "The formula is simple, so it is right"; scoring and display agreeing with each other | Where score and rank are computed, what the API returns, whether display re-computes | unit | Expected values copied from the implementation (oracle problem) |
| #2 | Ties share a place, missing scores are skipped (not 0), incomplete options are marked (unit proves the rank and completeness values the markers are derived from; the rendered markers stay a smoke assertion) | A missing score equals 0; ties are broken by sort order; a unit test proves the rendered badges | Ranking and tie semantics and the partial-score rule as implemented | unit | Happy-path-only, or asserting current tie behaviour as truth |
| #3 | Account B gets nothing from, and cannot write to, account A's rows across every resource | Being logged in means access is correct; RLS alone is enough | Every resource and endpoint, the RLS policies, how the user id reaches queries | integration (two real accounts on local Supabase) | Mocking the database or client so RLS is never exercised |
| #4 | Invalid scores, weights, names and caps are rejected server-side with an error redirect (`?error=`) and no write | Client-side checks protect the server | Validation at each write endpoint and DB constraints | integration (API against local Supabase) | Testing validation schemas in isolation instead of the real endpoint |
| #5 | Deleting a decision removes only that decision's children, and migrations preserve existing rows | Cascade works because the migration says so | FK and cascade definitions, the delete flow, data state before and after the migration | integration | Seeding clean data only, so orphans never appear |
| #6 | A failed read shows a visible error, and the score-entry form posts and persists | Smoke passing means the dashboard works | What smoke asserts today, the load-error branch, server-rendered form ids | integration plus a smoke extension | A markup snapshot with no behavioural meaning |
| #7 | The wheel is offered only for a fully scored first-place group of 2 or more and never alters ranking data | Eligibility is obvious from the UI | The eligibility logic and where the draw result stops | unit | Testing the spin animation or randomness |

## 3. Phased Rollout

Each row is a discrete rollout phase that will open its own change folder
via `/10x-new`. Status moves left-to-right through the values below; the
orchestrator updates Status as artifacts appear on disk.

| # | Phase name | Goal (one line) | Risks covered | Test types | Status | Change folder |
|---|------------|-----------------|---------------|------------|--------|---------------|
| 1 | Ranking correctness | Bootstrap the runner and prove score, order, tie and partial-score rules plus wheel eligibility against independent PRD oracles | #1, #2, #7 | unit | complete | context/changes/testing-ranking-correctness/ |
| 2 | API boundary: ownership and validation | Prove cross-account isolation and server-side validation against real RLS | #3, #4 | integration (local Supabase) | complete | context/changes/testing-api-ownership-validation/ |
| 3 | Data lifecycle and dashboard failure | Prove cascade and migration safety and visible load errors | #5, #6 | integration + smoke extension | complete | context/changes/testing-data-lifecycle-dashboard/ |
| 4 | Quality-gates wiring | Run the unit and integration suites as required CI gates | cross-cutting | gates | complete | context/changes/testing-quality-gates-wiring/ |

**Status vocabulary** (fixed — parser literals):

| Value | Meaning |
|-------|---------|
| `not started` | No change folder for this rollout phase yet. |
| `change opened` | `context/changes/<id>/` exists with `change.md`; research not done. |
| `researched` | `research.md` exists in the change folder. |
| `planned` | `plan.md` exists with a `## Progress` section. |
| `implementing` | Progress section has at least one `[x]` and at least one `[ ]`. |
| `complete` | Progress section is fully `[x]`. |

No AI-native phase: every risk above is deterministic and cheap to test, so a
model-based layer adds no signal under cost × signal.

## 4. Stack

The classic test base for this project. Recommendations are grounded in local
manifests and the tools exposed in the current session.

| Layer | Tool | Version | Notes |
|-------|------|---------|-------|
| unit + integration | Vitest (via Astro `getViteConfig`) | 5.1.2 (npm latest, checked: 2026-11-26) | installed in Phase 1 (`vitest.config.ts`, `npm test`). Astro docs prescribe `getViteConfig` in `vitest.config.ts`; pure-logic tests need only a plain config (research, Phase 1), so try the plain config first |
| backing store for integration | local Supabase (`npx supabase start`) | CLI 2.117.0 in CI | wired for local smoke and the CI `smoke` job (Vitest stays unit-only) |
| API mocking | none | n/a | Do not mock the database or auth; mock only a true external edge |
| auth-flow + page smoke | `scripts/smoke.mjs` | in repo | Exists; extended in Phase 3 |
| e2e browser | Playwright | 1.65.1 (npm latest, checked: 2026-11-26) | none yet; not scheduled — smoke extension is the cheaper layer for the dashboard risks |
| accessibility | eslint-plugin-jsx-a11y | 6.10.2 | Lint-time only |
| (optional) AI-native | Playwright MCP / browser tools — checked: 2026-11-26 | n/a | When NOT to use: any risk a deterministic assertion on HTML or API output can catch |

**Stack grounding tools (current session):**
- Docs: `ctx7` CLI (no Context7 MCP exposed) — checked Astro's Vitest guide (`getViteConfig`); checked: 2026-11-26
- Search: Exa MCP (`plugin-exa-exa`) — not used; checked: 2026-11-26
- Runtime/browser: IDE browser MCP and `playwright-cli` skill — available, not used; checked: 2026-11-26
- Provider/platform: `cursor-origin` only; no Supabase, Cloudflare or GitHub MCP exposed — not used; checked: 2026-11-26

## 5. Quality Gates

"Required after §3 Phase <N>" means the gate is enforced once that rollout
phase lands; before that, the gate is `planned`.

| Gate | Where | Required? | Catches |
|------|-------|-----------|---------|
| lint + typecheck (`npm run lint`, `npx astro check`) | local + CI | required (wired) | syntactic and type drift |
| build | local + CI | required (wired) | SSR build breakage |
| auth-flow smoke | CI (smoke job) | required (wired) | broken sign-up, sign-in and dashboard access |
| unit tests (`npm test`) | local + CI (`ci` job) | required (wired) | ranking, tie, partial-score and eligibility regressions |
| integration tests (local Supabase) | local + CI (`smoke` job) | required (wired) | ownership leaks, validation gaps, cascade errors |
| smoke extension for dashboard flows | CI (smoke job) | required (wired) | silent empty dashboard, broken score entry |
| post-edit hook | local (agent loop) | recommended after §3 Phase 1 | regressions at edit time |
| dashboard literals scan | pre-commit | required (wired) | raw colours and arbitrary values in the dashboard view |
| multimodal visual review | CI on PR | optional, 1–3 screens at most | visual issues deterministic checks miss |

## 6. Cookbook Patterns

How to add new tests in this project. Each sub-section is filled in once
the relevant rollout phase ships; before that, the sub-section reads
"TBD — see §3 Phase <N>."

### 6.1 Adding a unit test for ranking or scoring logic

- **Location**: beside the unit, as `<name>.test.ts` under `src/` (the runner only picks up `src/**/*.test.ts`).
- **Reference test**: `src/lib/weighted-sum.test.ts`, the `rankOptions` block. It declares one fixture table of options, scores and hand-computed totals at the top and builds every case from it.
- **Oracle rule**: every expected value is a hand calculation from a PRD rule (weight × score), never the output of the code under test. A weighted case where the unweighted sum would tie guards against ignoring weights.
- **Never assert** the order inside a tie (the code documents it as meaningless); compare tied options as sorted id lists. The 1, 1, 3 rank skip is accepted behaviour, not a PRD rule, and its test says so.
- **Check it protects something**: after writing, break the production rule on purpose (for example fill a missing score with 1, ignore weights, use dense ranks), confirm the test goes red, then restore.
- **Run locally**: `npm test` (single file: `npx vitest run src/lib/weighted-sum.test.ts`).

### 6.2 Adding a unit test for tie-wheel eligibility

- **Location and reference test**: `src/lib/weighted-sum.test.ts`, the `tieBreakCandidates` block.
- **Pattern**: write the ranked input by hand (rank and completeness set directly) so the expectation does not depend on the ranking function, then add one case through the real ranking to prove the two fit together. Cover: two and three tied leaders, a single leader, an incomplete first-place member (nothing offered), an incomplete option below first place (still offered), a tie below first place, `null` and empty input, and that the input is not changed.
- **Out of scope here**: the wheel component, spin animation and randomness (§7).
- **Run locally**: `npm test`.

### 6.3 Adding an integration test for an API endpoint (ownership and validation)

- **Location**: append a step (or `flatMap` of steps) to the linear `steps` array in `scripts/smoke.mjs`. Do not add a second Vitest HTTP suite.
- **Reference**: two-account child-id writes and criterion validation near the MacBook / Price setup; criteria 20-cap next to the options 20-cap block.
- **Pattern**: use separate cookie jars (`ownerJar`, `otherJar`), POST with `redirect: "manual"`, assert `302` via `errorAt()` (owned decision + `?error=`) or `exactError("…")` (no decision in the Location). After a rejected write, GET the owner dashboard and prove the row is unchanged (`bodyIncludes` / `bodyExcludes`).
- **Oracle**: expected redirect messages and caps come from the PRD / product copy (e.g. “Create a decision first”, “That name is already used”, at most 20), never from reading the handler source into the assertion.
- **Prerequisite**: Docker Desktop running, `npx supabase start`, app on `BASE_URL` (default `http://localhost:4321`). Smoke does not start those itself.
- **Out of scope here**: mocking Supabase or auth; unit-testing zod schemas alone. CI already runs smoke on the `smoke` job.
- **Run locally**: `npm run smoke` (with the server already up).

### 6.4 Adding a test for a schema change or cascade

- **Location**: append a step in `scripts/smoke.mjs` after a real delete of a decision that had children.
- **Pattern**: keep the existing UI assertions (deleted labels gone; sibling decision still shows its children), then count child rows with the **service role** (or direct SQL) so RLS cannot hide orphans. Reference: the “delete left no orphan options or criteria…” step.
- **Oracle**: expected counts are zero for the deleted `decision_id` — not “migration says CASCADE”.
- **Prerequisite**: local Supabase running (`npx supabase start`); smoke reads `API_URL` / `SERVICE_ROLE_KEY` from env or `supabase status -o env`.
- **Out of scope here**: full migration round-trip / preserve-rows suites.
- **Run locally**: `npm run smoke` (with the app up).

### 6.5 Extending the dashboard smoke / load-error coverage

- **Load-error (Risk #6)**: unit-test `src/lib/dashboard-load.ts` via `src/lib/dashboard-load.test.ts`. Assert that a failed decisions/options/criteria/scores read yields `"Could not load your decision"` and does not leave the happy-empty create path. Do not treat smoke green as proof of the load-error branch.
- **Score persistence**: already covered by smoke POSTs to `/api/scores` followed by a GET that shows the totals — extend that pattern; do not snapshot markup alone.
- **Run locally**: `npm test` for the mapper; `npm run smoke` for persistence.

### 6.6 Per-rollout-phase notes

(Optional. After each phase lands, `/10x-implement` appends a 2–3 line note
here capturing anything surprising the rollout phase taught.)

- **Phase 1 (ranking correctness)**: a plain `vitest.config.ts` was enough, since the logic has no Astro imports. A missing score adds nothing to the total, so a "missing counts as 0" bug is invisible in totals; the tests pin the `missing` and `complete` values instead, and a mutation that fills missing with 1 is what turns them red. On Windows, write markdown files without a BOM (PowerShell 5 `Set-Content -Encoding utf8` adds one).
- **Phase 2 (API ownership and validation)**: extend `scripts/smoke.mjs` rather than adding Vitest HTTP tests. Cross-account child update/delete with the owner's `decision_id` fails at the decision gate (`Create a decision first`). Criteria 20-cap sits next to the options cap after Price/Battery already exist.
- **Phase 3 (data lifecycle / dashboard failure)**: extract `dashboard-load` for Risk #6 unit tests; orphan proof for Risk #5 needs service-role counts, because RLS hides orphans from the anon HTTP client.
- **Phase 4 (quality-gates wiring)**: CI runs units on the `ci` job (`npm test`) and smoke on the `smoke` job (local Supabase + service role); deploy needs both.

## 7. What We Deliberately Don't Test

Exclusions for this rollout. Future contributors should respect these unless
the underlying assumption changes.

- **S-04 AI criteria suggestions** — the provider is not chosen and there is no code. Re-evaluate when S-04 implementation starts. (Source: Phase 2 interview Q5.)
- **Visual styling and design tokens** — already guarded by the dashboard literals scan. Re-evaluate if the scan is removed. (Source: AGENTS.md; proposed in the brief, not an interview answer.)
- **Tie-wheel spin animation and randomness** — the draw is client-only and not stored. Re-evaluate if the result is ever persisted. (Source: PRD FR-012; proposed in the brief, not an interview answer.)

## 8. Freshness Ledger

- Strategy (§1–§5) last reviewed: 2026-11-26
- Stack versions last verified: 2026-11-26
- AI-native tool references last verified: 2026-11-26

Refresh (`/10x-test-plan --refresh`) when:

- a new top-3 risk surfaces from the roadmap or archive,
- a recommended tool's `checked:` date is older than three months,
- the project's tech stack changes (new framework, new test runner),
- §7 negative-space no longer matches what the team believes.
