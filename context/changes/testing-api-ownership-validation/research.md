---
date: 2026-11-27T00:20:00+01:00
researcher: Cursor agent
git_commit: bc7d04f3ee0b7a0e1f15926db8cf8a8077a47515
branch: chore/archive-tie-breaker-and-tiles
repository: decision-maker
topic: "Ground rollout Phase 2 of test-plan.md: Risks #3 (cross-account access) and #4 (invalid input)"
tags: [research, codebase, api, rls, validation, smoke, testing]
status: complete
last_updated: 2026-11-27
last_updated_by: Cursor agent
---

# Research: API ownership and validation (test-plan Phase 2, Risks #3, #4)

**Date**: 2026-11-27
**Git Commit**: bc7d04f3ee0b7a0e1f15926db8cf8a8077a47515 (working tree also has uncommitted `context/changes/testing-api-ownership-validation/` and a §3 status edit in `test-plan.md`)
**Branch**: chore/archive-tie-breaker-and-tiles

## Research Question

For Risks #3 (cross-account access) and #4 (server accepts invalid input) in `context/foundation/test-plan.md`: where does each failure surface, does the planned response guidance hold, what does `scripts/smoke.mjs` already assert, what is the cheapest useful test layer, and can this machine run the local Supabase + two-account harness?

## Summary

- Both risks are real and live on the POST handlers under `src/pages/api/` plus RLS in `supabase/migrations/`. There are no GET/read API routes; the dashboard SSR is the read path.
- Failure shape is a **302 redirect to `/dashboard?error=…`** (or `/auth/signin`), not an HTTP 4xx body (`src/lib/dashboard-url.ts:1-5`; handlers use `context.redirect(...)`). The test-plan Risk Response Guidance for #4 that says "clean 4xx" is wrong and must be corrected to "error redirect with no write".
- `scripts/smoke.mjs` already exercises two real accounts against a live server and covers most of Risk #3 and a large slice of Risk #4. The cheapest layer that still adds signal is **extend that smoke-style HTTP harness** for the remaining gaps, not a second Vitest HTTP suite that duplicates it. Pure Vitest unit tests cannot exercise RLS or cookie sessions (`vitest.config.ts:4-12` is node-only, `src/**/*.test.ts`, no server bootstrap).
- Local tooling: Supabase CLI **2.117.0** is available (matches CI). Docker Engine is installed but **the daemon is not running** on this machine (`docker info` failed to open `dockerDesktopLinuxEngine`). Phase 2 verification needs Docker Desktop started before `npx supabase start`.
- Hot-spot directories `src/pages/api` and `supabase/migrations` are the right places; they are not misleading.

## Detailed Findings

### API surface and auth gate (Risks #3, #4)

- Inventory under `src/pages/api/` (inspected): `decisions.ts`, `options.ts`, `criteria.ts`, `scores.ts`, `auth/signup.ts`, `auth/signin.ts`, `auth/signout.ts`. All are POST-only.
- Middleware sets `locals.user` on every request via `supabase.auth.getUser()` (`src/middleware.ts:7-16`) but `PROTECTED_ROUTES` is only `["/dashboard"]` (`middleware.ts:4`). `/api/*` is not middleware-protected; each write handler checks `locals.user` itself and redirects to `/auth/signin` when missing (e.g. `decisions.ts:11-14`, `options.ts:16-18`, `scores.ts:14-16`).
- Error redirects go through `dashboardUrl(decisionId?, error?)` which builds `/dashboard?decision=…&error=…` (`src/lib/dashboard-url.ts:1-5`). That is the observable failure mode for validation and ownership misses.

### Ownership path (Risk #3)

- **Decisions**: create stamps `user_id: user.id` (`decisions.ts:44-46`). Rename and delete filter `.eq("id", …).eq("user_id", user.id)` and treat zero returned rows as "Decision not found" (`decisions.ts:68-81`, `93-106`).
- **Options / criteria / scores**: first resolve the decision with `.eq("id", decisionId).eq("user_id", user.id)` (`options.ts:33-41`; same pattern in `criteria.ts` and `scores.ts:31-39`). Child writes then scope to that owned `decision.id`. A foreign `decision_id` yields "Create a decision first" with no write (`options.ts:40-41`).
- **Scores** additionally require the option to belong to that decision (`scores.ts:47-55`) and only accept `score_<criterionId>` keys for criteria loaded for that decision (`scores.ts:58-91`).
- **RLS** (final migration set): every table has RLS enabled and select/insert/update/delete policies scoped to the owner.
  - `decisions`: `auth.uid() = user_id` (`20261011142249_create_decisions.sql:9-19`; update/delete added in `20261117000000_allow_multiple_decisions.sql:7-16`).
  - `options` / `criteria`: EXISTS parent decision with `decisions.user_id = auth.uid()` (`20261011183800_create_options_and_criteria.sql:42-98`, `:143-199`).
  - `scores`: EXISTS join through option and criterion to the same owned decision (`20261116232000_create_scores.sql:11-82`).
- **Same-user silent success gap (not cross-account):** `options` update/delete filter by `id` + owned `decision_id` but do not check affected row count (`options.ts:53-58`, `85-95`). A wrong option id that belongs to another of *this* user's decisions (or a non-matching id) can return a success redirect with no write. Cross-account writes still fail because the foreign option is not under the owned decision and RLS would also block. Smoke does not cover cross-account option/criterion update-or-delete by child id.

### Validation path (Risk #4)

| Rule | Where enforced | Smoke coverage |
|------|----------------|----------------|
| Decision title trim 1–200 | App zod (`decisions.ts:6`, `:26-28`) | Blank title yes (`smoke.mjs:189-193`); length >200 not asserted |
| Decision count ≤ 20 | App only (`decisions.ts:8`, `:31-41`); **no DB trigger** | 21st decision yes (`smoke.mjs:678-702`) |
| Option / criterion name 1–200 | App zod (`options.ts:6`; `criteria.ts` same) | Blank option yes; blank/oversized criterion name no |
| Option / criterion duplicate names (case-insensitive) | DB unique index + API maps `23505` (`options.ts:9-10`) | Option duplicate yes (`smoke.mjs:263-268`); **criterion duplicate no** |
| Option / criterion count ≤ 20 | DB BEFORE INSERT trigger (`create_options_and_criteria.sql:28-29`, `:129-130`); API maps message (`options.ts:11`, `criteria.ts:12`) | 21st option yes (`smoke.mjs:516-535`); **21st criterion no** |
| Weight integer 1–5 | App zod + DB CHECK (`criteria` migration `:108`) | Weight 9 yes (`smoke.mjs:269-278`); weight 0 / non-numeric no |
| Score integer 1–5 | App zod + DB CHECK (`scores` migration `:7`; `scores.ts:7`, `:85-87`) | 0, 6, `abc` yes (`smoke.mjs:435-450`); negative / float not asserted |
| Validate-all-cells-before-write | Comment + loop in `scores.ts:68-91` | Covered by the bad-score cases (ranking totals unchanged) |

### Existing tests

- Unit suite (`npm test`): only `src/lib/weighted-sum.test.ts`. No API or RLS tests.
- `scripts/smoke.mjs`: live-server auth + form POSTs with separate cookie jars (`ownerJar`, `otherJar`, `flowJar` at lines 12-14). Does **not** start the server or Supabase; assumes `BASE_URL` (default `http://localhost:4321`, line 7).
- Isolation already asserted: other dashboard excludes owner content (`253-257`); other cannot score/rename/delete/create against owner's decision (`467-560`); owner data survives (`546-550`); caps are per-account (`703-712`).
- CI smoke job (`.github/workflows/ci.yml`): starts local Supabase with CLI 2.117.0, writes `.env`/`.dev.vars`, `npm run build`, `npm run preview -- --port 4321`, then `npm run smoke`.

### Local two-account harness

- Signup: `POST /api/auth/signup` with email+password → redirect `/auth/confirm-email` (`src/pages/api/auth/signup.ts:4-19`). Sign-in: `signInWithPassword` → `/` (`signin.ts:13-19`).
- Local Supabase has `enable_confirmations = false` (`supabase/config.toml:209`), so smoke's immediate sign-in after signup works. Captcha is disabled in config. Signup rate limit is 30 / 5 min / IP (`config.toml:189-190`) — fine for two or three accounts.
- Session is HTTP cookies set by `@supabase/ssr` (`src/lib/supabase.ts:5-20`). Smoke treats the jar as opaque (`storeCookies` / `cookieHeader`, `smoke.mjs:16-27`) and calls APIs with `redirect: "manual"` (`:30-44`).
- No service-role key in the app path; only `SUPABASE_URL` / `SUPABASE_KEY` (anon) via `astro:env/server`.
- **Tooling on this machine (2026-11-27):** `npx supabase --version` → 2.117.0. `docker --version` → 29.6.2. `docker info` failed: Docker Desktop engine pipe not present — daemon not running. `supabase/config.toml` exists.

## Response guidance verdicts

| Risk | Plan guidance | Verdict |
|------|---------------|---------|
| #3 | Prove account B gets nothing from / cannot write to A's rows; challenge "logged in ⇒ access" and "RLS alone"; avoid mocking DB | **Holds**, with refinement: app layer already filters by `user_id` *and* RLS exists. A useful test must hit the real HTTP handlers with two cookie jars (or two authenticated Supabase clients) so both layers are exercised. Smoke already does most of this; Phase 2 should fill the option/criterion update-delete-by-id gap rather than re-assert the create path. |
| #4 | Prove invalid input rejected with clean 4xx and no write; avoid testing schemas in isolation | **Correct the failure shape**: observed behaviour on the inspected handlers is **302 + `?error=`**, not 4xx (`dashboard-url.ts:1-5`). "No write" holds for the zod failures and for ownership misses. Prefer calling the real endpoints (smoke-style) over unit-testing zod schemas. Gaps to add: criterion duplicate name, criteria 20-cap, weight 0 / malformed, optionally title length >200. |

Neither risk is speculative. Hot-spot evidence for `src/pages/api` and `supabase/migrations` matches where the failure paths live.

## Test-layer notes for planning

- **Cheapest useful layer for remaining signal:** extend `scripts/smoke.mjs` (or extract shared helpers into a small Node module that both smoke and a dedicated script import) and run against local Supabase + `astro` preview/dev — the same shape CI already uses. This reuses cookie jars, `errorAt` / `exactError`, and the two-account setup.
- **Do not** put these cases in `src/**/*.test.ts` under plain `npm test` without a server bootstrap: Vitest is configured for pure-logic unit tests only (`vitest.config.ts:4-12`).
- **Do not** mock Supabase or replace RLS with fakes (lesson: "Exercise automation through real entry points and intended credentials"; plan anti-pattern for #3).
- Expected assertions should pin redirect location and that owner data is unchanged — matching smoke's style. Prefer `exactError("…")` for new cases where the message is stable (`You can add at most 20 criteria`, `That name is already used`).
- Prerequisite for local runs: start Docker Desktop, then `npx supabase start` (or the CI-equivalent excluded set), configure `SUPABASE_URL`/`SUPABASE_KEY`, run the app, then the script.

## Code References

- `src/pages/api/decisions.ts:8-41,68-106` — decision cap, ownership on rename/delete
- `src/pages/api/options.ts:9-12,33-41,53-58,85-95` — ownership gate, duplicate/cap error mapping, update/delete without rowcount
- `src/pages/api/criteria.ts:10-13` — criteria duplicate/cap error mapping (mirror of options)
- `src/pages/api/scores.ts:7,31-91` — score 1–5 validation and owned decision/option checks
- `src/lib/dashboard-url.ts:1-5` — error redirect shape
- `src/middleware.ts:4,7-21` — only `/dashboard` is middleware-protected
- `src/lib/supabase.ts:5-20` — cookie-based SSR client
- `src/pages/api/auth/signup.ts:4-19` / `signin.ts:13-19` — signup/signin redirects
- `supabase/migrations/20261011142249_create_decisions.sql:9-19` — decisions RLS
- `supabase/migrations/20261011183800_create_options_and_criteria.sql:28-29,42-98,108,129-130,143-199` — options/criteria RLS, weight check, 20-caps
- `supabase/migrations/20261116232000_create_scores.sql:7,11-82` — score range + RLS
- `supabase/migrations/20261117000000_allow_multiple_decisions.sql:7-16` — decisions update/delete policies
- `supabase/config.toml:189-190,209` — rate limit and confirmations off
- `scripts/smoke.mjs:7,12-14,112-115,174-278,435-560,678-712` — BASE_URL, jars, helpers, isolation and validation steps
- `vitest.config.ts:4-12` — unit-only runner
- `.github/workflows/ci.yml` — smoke job boots Supabase + preview

## Architecture Insights

- Defense in depth: app filters by `user_id` *before* child writes, and RLS repeats the ownership predicate. A regression that drops the app filter can still be caught by RLS if the test uses the anon key and a real user JWT (cookie session) — which smoke already does.
- Caps are split: decisions = app count; options/criteria = DB triggers. Tests must hit the insert path that actually enforces each cap.
- Form POST + redirect is the product contract; JSON 4xx is not.

## Historical Context (from prior changes)

- `context/changes/testing-ranking-correctness/` — Phase 1 landed Vitest for pure ranking logic; deliberately left API/RLS to Phase 2.
- `context/foundation/test-plan.md` §3 Phase 2 and §2 Risks #3/#4 — source of the response guidance under review.
- Smoke grew alongside S-03 / S-06 / S-05 work; its two-account and cap steps are the current regression net for these risks.

## Related Research

- `context/changes/testing-ranking-correctness/research.md` — Phase 1; confirms unit layer stops at pure logic.

## Open Questions

- Whether production Supabase has email confirmations enabled (local `config.toml` has them off). Smoke and Phase 2 local runs assume off.
- Whether Phase 2 should keep new cases inside `scripts/smoke.mjs` or extract a shared helper module — a planning choice; both preserve the proven harness.
- Postgres table-owner RLS bypass (`FORCE ROW LEVEL SECURITY` is not in the migrations). Irrelevant for the anon-key app path smoke uses; only matters if a future test uses a privileged role.
