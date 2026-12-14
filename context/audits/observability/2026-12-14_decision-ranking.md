---
type: observability-audit
date: 2026-12-14 21:56
mode: audit
commit: f401d4e
branch: chore/archive-tie-breaker-and-tiles
dirty_tree: true
areas: [decision-ranking]
area_source: foundation
runtime_proof: not-run
error_tracker: none
previous_report: null
findings: { critical: 2, high: 4, medium: 2, low: 0 }
---

# Observability audit — decision ranking (2026-12-14)

One flow: a signed-in user opens `/dashboard`, the server loads the decision, options, criteria and scores, and renders the weighted ranking (PRD US-01 / FR-007). Saving a score `POST`s to `/api/scores` and redirects back. The user asked for exactly one critical flow; this is the primary success criterion. Plumbing covers the shared gate those requests pass through.

The working tree was dirty at `f401d4e`. This report describes that tree. It does not include later edits.

## 1. TL;DR

- `supabase.auth.getUser()` returns auth and network failures as `{ error }`. Middleware keeps only `data.user`, so an auth outage on this flow is the same `302` to `/auth/signin` as being logged out. No `?error=`, no log.
- Score writes and dashboard reads do show a sentence, but the driver error is replaced by fixed copy. The HTTP result is `302` or `200`, the same family as success, and nothing records the PostgREST code or which query failed.
- `src/` never logs. The only server log of an exception is Astro's catch, and that runs only when something throws. These Supabase failures do not throw.
- A realistic auth outage during ranking is invisible: the visitor sees a normal sign-in form, and a responder sees a logged-out redirect.

## 2. Capture model

**Runtime (in repo).** Astro 7 SSR, `output: "server"` (`astro.config.mjs:11`), Cloudflare Workers adapter (`astro.config.mjs:16`). Ranking HTML is rendered on the server. The tie-breaker wheel is a React island and is outside this audit. No cron, queue, or `waitUntil` call in `src/`. No `wrangler.toml` in the repo.

**Error tracker (in repo).** No Sentry, Datadog, Rollbar, OpenTelemetry, or other reporter in `package.json` or `src/`. No init site, no `captureException`, no `beforeSend`.

**Capture boundary (in repo).** The only middleware is `src/middleware.ts:6-25`. It runs inside Astro's request `try`. There is no tracker middleware and no `src/pages/500.astro`.

When a handler throws, Astro catches it, writes `err.stack || err.message || String(err)` to the console logger, and returns status 500 (`node_modules/astro/dist/core/routing/handler.js:101-108`). The default error response starts from `new Response(null, { status })` (`node_modules/astro/dist/core/errors/default-handler.js:105`). The visitor does not get the cause in the body. The log line is a string, not the `Error` object. Production Astro does not emit its own access log from application code.

**Logging (in repo).** No logger module. No `console.*` call under `src/`.

**Scrubbing and sampling (in repo).** None.

**Deploy identity (in repo).** No release or environment tag is set on a reporter, because there is no reporter. `SUPABASE_URL` and `SUPABASE_KEY` are optional server secrets (`astro.config.mjs:19-21`). `createClient()` returns `null` when either is missing (`src/lib/supabase.ts:5-7`).

**What `getUser` actually returns (verified in `@supabase/auth-js@2.116.0`).** `_getUser` catches `AuthError` and returns `{ data: { user: null }, error }` (`node_modules/@supabase/auth-js/dist/module/GoTrueClient.js:2716-2723`). A failed `fetch` becomes `AuthRetryableFetchError` with status `0` (`lib/fetch.js:115-120`). HTTP 500–504 and 520–530 become the same class (`lib/fetch.js:22-24`, `35-43`). `AuthRetryableFetchError` is an `AuthError` (`lib/errors.js:217-220`), so it takes the return path, not the rethrow at `GoTrueClient.js:2725`. A missing session is `AuthSessionMissingError` (`GoTrueClient.js:2706-2707`), and only that error clears the stored session (`2720-2721`).

**Assumptions (outside the repo, not findings):**

- Cloudflare Workers collects console output and invocation status in production. Unconfirmed. This repo has no `wrangler.toml`; logpush and alert rules would live in the dashboard.
- No error tracker is injected at the edge. Unconfirmed; the layout loads no script (`src/layouts/Layout.astro`).
- Source maps are uploaded outside this repo, if at all. Unconfirmed.

## 3. What reaches the tracker

Static only. No probe suite was run (`runtime_proof: not-run`). There is no in-repo tracker, so the "tracker" column is "no SDK". "Platform logs" means the Workers console, which is assumed on.

| Failure shape | Response | Platform logs | Tracker | Verdict |
| --- | --- | --- | --- | --- |
| `getUser()` returns `AuthRetryableFetchError` (network or GoTrue 5xx) while a session cookie exists | `302` `/auth/signin`, no `?error=` | nothing; the error object is dropped | no SDK | missed |
| Score `POST` Supabase `{ error }` | `302` `/dashboard?error=<fixed sentence>` | nothing | no SDK | poor |
| Dashboard read `{ error }` | `200` HTML plus one alert | nothing | no SDK | poor |
| Thrown exception in a route | `500`, cause not in the body | one `console.error` of the stack string | no SDK | partial |
| `signOut()` returns `{ error }` | `302` `/` | nothing | no SDK | missed |

## 4. Systemic root causes

1. **Auth failures are returned, then discarded.** `getUser()` yields `{ error }` for `AuthRetryableFetchError` (`GoTrueClient.js:2716-2723`). `src/middleware.ts:10-13` reads `data.user` and drops `error`, then `19-20` redirects `/dashboard` to `/auth/signin` when `user` is null. `/api/scores` does the same redirect when `locals.user` is null (`src/pages/api/scores.ts:14-17`), so the score API never sees the outage. A missing session and an auth outage are one branch. Explains R1.

2. **A handled Supabase `{ error }` becomes a fixed sentence on a success-shaped status.** Score saves (`src/pages/api/scores.ts:38-39`, `54-55`, `64-65`, `95-96`, `102-103`), the dashboard load (`src/lib/dashboard-load.ts:31-32`, `55-56`, `63-64`), and the other write routes (P2) replace the driver error with copy and `context.redirect` or a `200` page. Success on the score route is also a `302` (`scores.ts:107`). Status-based 5xx collection does not see these. The PostgREST `code`, `message`, and `details` are not logged. Explains R2, R3, P2.

3. **Nothing in application code records an error, and these paths never throw.** `src/` has no `console.*` and no logger call. Astro logs a stack only inside the catch at `handler.js:101-102`. PostgREST returns `{ error }` unless `throwOnError()` is used; this client never calls it (the page and the routes branch on `error`). A caught failure never reaches that catch. Explains why R1–R3 and P1–P3 leave no log line.

## 5. Findings by area

### Decision ranking

| # | Location | Category | Severity | What happens in production | Fix direction |
| --- | --- | --- | --- | --- | --- |
| R1 | `src/middleware.ts:10-21`; score API follows at `src/pages/api/scores.ts:14-17` | missing-throw | critical | GoTrue is down or `fetch` fails. `getUser()` returns `AuthRetryableFetchError` and a null user. `/dashboard` and `POST /api/scores` respond `302` to `/auth/signin` with no `?error=`. `src/pages/auth/signin.astro:5` and `src/components/auth/ServerError.tsx:8` render a normal sign-in form, because there is no message. Cookies stay (the SDK removes the session only for `AuthSessionMissingError`). A responder sees the same redirect as a logged-out visit. No log, no status, no error name. A null Supabase client (`src/lib/supabase.ts:5-7`, `middleware.ts:14-16`) takes the same redirect, but that branch has no error object. | Treat `AuthRetryableFetchError` and any auth error with status ≥ 500 as an outage: log the `Error` (name, status, stack) and return `503` with a stable sentence. Leave `AuthSessionMissingError` and other 4xx results on the sign-in redirect. |
| R2 | `src/pages/api/scores.ts:38-39`, also `54-55`, `64-65`, `95-96`, `102-103` | flattened-response | high | A PostgREST or network error on the ownership read is the same `302` as a bad id: "Create a decision first" (`27-28` uses that sentence for an invalid id). `maybeSingle` uses `error: null` when zero rows match, so a real `decisionError` is the only way this is an outage, and it is thrown away. Option, criteria, upsert, and delete failures all become "Could not save the scores". The user sees that alert (`DecisionDashboard.astro:94-97`). A responder sees a `302`, same as a successful save (`107`), with no code and no step name. Upsert and delete are two calls: the second can fail after the first committed. | Branch `error` apart from a missing row. Log the operation and the PostgREST code, message, and status. Keep validation copy for invalid input only. |
| R3 | `src/lib/dashboard-load.ts:31-32`, `55-56`, `63-64`; rendered from `src/pages/dashboard.astro:89-96` and `src/components/dashboard/DecisionDashboard.astro:99-102` | flattened-response | high | Any failure of the decisions, options, criteria, or scores read becomes "Could not load your decision". The page still renders, so the status is `200`. The user sees an alert and not the table (this is not the empty ranking). A responder sees `GET /dashboard` `200` and cannot tell which query failed. The error object, including a fetch stack in `details`, is never read. | Log the query name, decision id, and `code` / `message` / status, then keep the one user-facing sentence. |

### Platform / plumbing

| # | Location | Category | Severity | What happens in production | Fix direction |
| --- | --- | --- | --- | --- | --- |
| P1 | `src/pages/api/auth/signout.ts:6-9` | swallowed | critical | `signOut()`'s `{ error }` is ignored. The handler always redirects to `/`. A failed revoke still looks like a completed sign-out. Nothing records status or code. | Log the auth error and do not treat a returned `error` as a finished sign-out. |
| P2 | `src/pages/api/options.ts:40-41`, `src/pages/api/criteria.ts:41-42`, `src/pages/api/decisions.ts:36-37`, `50-51`, `76-77`, `101-102` | flattened-response | high | Same mechanism as R2, on the other writes. A parent-decision read error and a missing row both redirect with "Create a decision first" (options, criteria). Count, insert, update, and delete errors on decisions all redirect with "Could not save the decision". `saveErrorMessage` (`options.ts:9-12`, `criteria.ts:10-13`) keeps only unique-violation `23505` and an "at most 20" substring; every other database failure becomes the generic sentence, and `details` is dropped. | Split `error` from "not found". Log the driver fields before choosing copy. |
| P3 | `src/pages/api/auth/signin.ts:15-16`, `src/pages/api/auth/signup.ts:15-16` | flattened-response | high | `signInWithPassword` / `signUp` return `AuthError` instead of throwing. The route puts `error.message` on a `302` and logs nothing. An auth 5xx and a bad password are the same kind of redirect. The provider text is what the next URL contains; status and code are gone. | Log `name`, `status`, and `code`. Show a stable sentence. Keep the provider message out of the query string. |
| P4 | `src/layouts/Layout.astro` (no script); islands at `src/pages/auth/signin.astro:14`, `src/pages/auth/signup.astro:14` | coverage-gap | medium | No `window.onerror`, no `unhandledrejection`, no React error boundary. A hydration or island crash stays in the browser and never reaches worker logs. | One client reporter in the layout, plus a boundary that reports and shows a fallback. |
| P5 | `node_modules/astro/dist/core/routing/handler.js:101-108`; no `src/pages/500.astro` | identity-lost | medium | A real throw becomes status 500 and one console string of the stack. The body does not carry the cause (`default-handler.js:105`). Template errors after the stream has started were not re-checked in this run. | Report the `Error` object from that catch, and give the 500 response a stable sentence. |

## 6. Recommended fix order

1. **R1 — auth outage vs missing session.** One branch in the gate in front of the ranking page and `POST /api/scores`. Log the `AuthError` object and return `503` with a stable sentence. Do not redirect to sign-in. Closes the only critical miss on this flow. Privacy: log `name`, `status`, `code`, `message`, and stack; do not log cookies or the access token.
2. **P1 — sign-out.** Same class of dropped auth `{ error }`, on a route this flow does not own.
3. **R2 and P2 — stop collapsing `{ error }` into "not found" / "could not save".** Log the driver fields. Keep the `302 ?error=` copy for validation only. One shared helper closes the score route and the other writes.
4. **R3 — log which dashboard query failed** before returning `DASHBOARD_LOAD_ERROR`. The alert can stay.
5. **P3, then P4 and P5.** Sign-in copy and status, then client crashes, then the throw-path body. These are fidelity, not the blind spot on ranking.

## 7. Changes since last audit

Omitted. First report. `context/audits/observability/` had no earlier file.

## 8. Method and limits

- Area auditor [decision ranking](c5a750d6-2e62-4853-b1a4-89da6ad73852) and plumbing auditor [observability plumbing](285ca052-d9d0-447d-b4f6-0c5be08e7401), read-only, launched together.
- Spot-checked by hand: `src/middleware.ts`, `src/pages/api/scores.ts`, `src/lib/dashboard-load.ts`, `src/pages/dashboard.astro`, `src/components/dashboard/DecisionDashboard.astro`, `src/pages/api/auth/signout.ts`, `signin.ts`, `signup.ts`, `src/pages/api/options.ts`, `criteria.ts`, `decisions.ts`, `src/pages/auth/signin.astro`, `src/components/auth/ServerError.tsx`, `src/layouts/Layout.astro`, plus the auth-js and Astro lines cited above. The `getUser` return path and the `AuthRetryableFetchError` mapping match the installed `2.116.0` sources.
- Deduped: both auditors reported the dropped `getUser` error. It is one finding (R1). The score-route collapse (R2) and the same predicate on options, criteria, and decisions (P2) are one mechanism, listed once per area.
- Dropped: "no Sentry" and "no wrangler.toml" are assumptions, not findings. The plumbing note that a streamed template error skips `logger.error` was not re-read; it is not a finding here.
- Repo sweep of `src/` (excluding tests): empty `catch` 0, `console.*` 0, `throw new Error` in application code 0. The holes are ignored result objects, not empty catches.
- Runtime proof was not run. The user did not pass `--runtime`. The critical claim is a returned error object, which the SDK source and the middleware show without booting the app. No probe harness was created.
- Not verifiable from the repo: whether production Workers log collection and alerts are actually on.
