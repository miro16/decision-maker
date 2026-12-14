---
change_id: surface-auth-outage
title: Surface an auth outage instead of a sign-in redirect
status: implemented
created: 2026-12-14
updated: 2026-12-14
archived_at: null
---

## Notes

From the decision-ranking observability audit (R1): `getUser()` returns `AuthRetryableFetchError` and middleware drops it, so `/dashboard` and `POST /api/scores` redirect to sign-in with no error. The outage must be a 503 on the response, and the AuthError object must be logged so monitoring can see the cause.
