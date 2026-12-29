---
change_id: ai-criteria-suggestions
title: User can get model-suggested criteria and add chosen ones
status: implementing
created: 2026-11-16
updated: 2026-12-15
archived_at: null
---

## Notes

S-04 from context/foundation/roadmap.md. PRD: FR-011, US-02. A language model suggests criterion names for the owner's decision (for example price and mileage when buying a car). The owner adds a chosen suggestion with their own weight 1–5 through the existing criteria endpoint. The model never sets weights, scores, or the ranking.

Provider chosen 2026-12-15: Cloudflare Workers AI, model `@cf/zai-org/glm-4.7-flash`, binding `AI` (no API key). `LLM_MODEL` stays optional so CI returns `not_configured` without a call. The route takes `decision_id` and checks ownership, because an account now has many decisions. No codebase research file was written. The plan is grounded in a direct read of `src/pages/api/criteria.ts`, `src/pages/dashboard.astro`, `src/components/dashboard/DecisionDashboard.astro`, `astro.config.mjs`, and `scripts/scan-dashboard-literals.mjs`.
