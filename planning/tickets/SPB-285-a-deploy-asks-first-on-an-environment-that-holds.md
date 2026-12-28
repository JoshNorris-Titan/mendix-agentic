---
id: SPB-285
title: "A deploy asks first on an environment that holds Production's data"
type: bug
status: cancelled
priority: P2
epic: SPB-263
estimate: 
assignee: josh
labels: []
depends_on: [SPB-267]
requested_by: 
---

# SPB-285 — A deploy asks first on an environment that holds Production's data

## Context

Found while building SPB-268 (2026-12-23), not checked by the main session. cloud-deploy restarts the app and so can start scheduled jobs on real people's data, but doesn't ask for the typed yes when changes.jsonl says the environment was given Production's data. cloud-environment does ask for a start, restart, scaling and turning an event on.

## Acceptance criteria

- [ ] A deploy to an environment that was given Production's data waits for Josh's typed yes and says why
- [ ] It works from a restore the suite itself made, so it ships with the backups part (SPB-267)

## Notes

- The code and its tests are in 3.4.0 (`lib/portal-deploy.mjs`, `realData`), but only the backups part records that an environment was given Production's data. Until SPB-267 is released it never asks, and the 3.4.0 texts say so.

**Cancelled 2026-12-28 by Josh.** The code and its tests are done and shipped in 3.4.0. It starts working when the backups part ships, so the one check left is now a criterion on SPB-267. How the yes is given follows SPB-298, not a typed code.
