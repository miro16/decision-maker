---
change_id: testing-data-lifecycle-dashboard
title: Test data lifecycle cascade and dashboard load-failure visibility
status: implemented
created: 2026-11-27
updated: 2026-11-27
archived_at: null
---

## Notes

Open a change folder for rollout Phase 3 of context/foundation/test-plan.md: "Data lifecycle and dashboard failure". Risks covered: #5, #6 (primary focus #6 — failed read leaves an empty dashboard with no error). Test types planned: integration + smoke extension. Risk response intent: #5 prove deleting a decision removes only that decision's children and migrations preserve existing rows, against real FK/cascade state not clean-only seeds; #6 prove a failed read shows a visible error and the score-entry form posts and persists, without treating smoke green as proof the load-error branch works. After creating the folder, follow the downstream continuation rule.
