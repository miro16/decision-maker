---
change_id: testing-api-ownership-validation
title: Test API ownership isolation and server-side validation
status: implemented
created: 2026-11-27
updated: 2026-11-27
archived_at: null
---

## Notes

Rollout Phase 2 of context/foundation/test-plan.md: API boundary ownership and validation (Risks #3, #4). Implementation extends scripts/smoke.mjs for the research gaps (cross-account option/criterion update+delete by child id; criterion duplicate; weight 0/non-numeric; criteria 20-cap). Failures asserted as 302 + ?error=, not JSON 4xx. Cookbook in test-plan §6.3.
