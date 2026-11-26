---
change_id: testing-ranking-correctness
title: Test the ranking, tie, partial-score and wheel-eligibility rules
status: implementing
created: 2026-11-26
updated: 2026-11-26
archived_at: null
---

## Notes

Rollout Phase 1 of context/foundation/test-plan.md: "Ranking correctness". Risks covered: #1, #2, #7. Test types planned: unit (bootstrap the Vitest runner first). Risk response intent: #1 prove hand-computed PRD examples (weight x score) give the exact expected score and order, with expected values from the PRD, not the code; #2 prove ties share a place, missing scores are skipped (not counted as 0) and incomplete options are marked; #7 prove the tie wheel is offered only for a fully scored first-place group of 2 or more and never alters ranking data.
