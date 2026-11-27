# Quality Gates Wiring — Plan Brief

> Full plan: `context/changes/testing-quality-gates-wiring/plan.md`
> Research: `context/changes/testing-quality-gates-wiring/research.md`

## What & Why

Rollout Phase 4 of `context/foundation/test-plan.md`: make the named §5 gates real in CI. Today CI can be green while `npm test` never runs; smoke already covers integration cases but does not export `SERVICE_ROLE_KEY` for the orphan check.

## Starting Point

`.github/workflows/ci.yml` has `ci` (lint, check, build), `smoke` (local Supabase → preview → smoke), and `deploy`. Triggers already use `main`. Units exist locally (`npm test`); Phase 2–3 cases live in `scripts/smoke.mjs`.

## Desired End State

Every PR/push to `main` fails if the unit suite fails. Smoke runs with an explicit service-role env for orphan counts. §5/§4/AGENTS match reality (wired gates; CI on `main`).

## Key Decisions Made

| Decision | Choice | Why | Source |
| -------- | ------ | --- | ------ |
| Unit gate | `npm test` on existing `ci` job | Cheapest; same path as lint | Research + plan OK |
| Step order | After `astro check`, before `build` | Fail fast on logic before SSR build | Plan |
| Integration gate | Existing `smoke` job | Cases already there; no second suite | Research |
| Orphan harden | Export `SERVICE_ROLE_KEY` (+ `API_URL`) on smoke step | Avoid fragile `npx` spawn in CI | Research |
| Docs | §5 + §4 + AGENTS in this change | Stale master note and “none yet” | Research |
| New product tests | None | Phase 4 is gating only | Brief |

## Scope

**In scope:** `ci.yml` edits, §5/§4/AGENTS (and a short CI note if useful).

**Out of scope:** new assertions, Playwright, post-edit hook, literals in CI, deploy changes, workflow rewrite.

## Phases at a Glance

| Phase | What it delivers | Behavior asserted |
| ----- | ---------------- | ----------------- |
| 1. Unit gate in `ci` | `npm test` step | CI fails when units fail |
| 2. Smoke service-role env | `SERVICE_ROLE_KEY` on smoke | Orphan step uses env, not status spawn |
| 3. Docs | §5 wired, §4/AGENTS fixed | Docs match CI |

**Prerequisites:** Phases 1–3 complete (units + smoke cases exist).
**Estimated effort:** one short session.
