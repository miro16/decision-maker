# API Ownership & Validation Tests — Plan Brief

> Full plan: `context/changes/testing-api-ownership-validation/plan.md`
> Research: `context/changes/testing-api-ownership-validation/research.md`

## What & Why

Close the remaining smoke gaps for Risks #3 (cross-account child writes) and #4 (invalid criteria input / criteria 20-cap) by extending `scripts/smoke.mjs`. This is rollout Phase 2 of `context/foundation/test-plan.md`.

## Starting Point

Smoke already covers most ownership and validation paths with two cookie jars against a live server. Vitest stays unit-only. Gaps: option/criterion update+delete by child id from another account; criterion duplicate name; weight 0 / non-numeric; criteria 20-cap.

## Desired End State

`npm run smoke` fails when those ownership or validation rules regress. §6.3 and `AGENTS.md` document the pattern. Risk #4 guidance says error redirect, not 4xx.

## Key Decisions Made

| Decision | Choice | Why | Source |
| -------- | ------ | --- | ------ |
| Test layer | Extend `scripts/smoke.mjs` | Cheapest layer that hits real handlers + RLS | Research |
| Scope | Research gaps only | Enough signal; no second harness | User (ship now) |
| Failure shape | Assert `302` + `?error=` | Observed product contract | Research |
| §2 #4 wording | Backport to redirect / no write | Plan said “4xx”; code does not | Research |
| CI wiring | Not in this change | Rollout Phase 4 | test-plan §3 |

## Scope

**In scope:** smoke gap cases, §6.3 cookbook, `AGENTS.md` Testing note, Risk #4 guidance fix.

**Out of scope:** Vitest HTTP suite, mocked Supabase, CI gate wiring, title length >200, negative/float scores, same-user silent success on wrong child id.

## Phases at a Glance

| Phase | What it delivers |
| ----- | ---------------- |
| 1. Ownership + validation gaps in smoke | Child-id isolation, criterion dupe, weight 0/abc, criteria 20-cap |
| 2. Docs | §6.3, AGENTS Testing, §2 #4 wording, §3 status |

**Prerequisites:** Docker Desktop, `npx supabase start`, app on `BASE_URL`.
**Estimated effort:** one session (already implemented with the plan).
