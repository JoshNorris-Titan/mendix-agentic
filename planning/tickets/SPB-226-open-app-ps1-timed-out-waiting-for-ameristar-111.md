---
id: SPB-226
title: "open-app.ps1 timed out waiting for ameristar-1117's lock file though Studio Pro had started"
type: bug
status: in-progress
priority: P3
epic: 
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-226 — open-app.ps1 timed out waiting for ameristar-1117's lock file though Studio Pro had started

## Context

From SPB-118 (2026-12-18). Opening the 11.17 proof copy spb-072-proof (apps.json ameristar-1117, port 7800) with planning/tools/open-app.ps1 reported a timeout waiting for the .mpr.lock although that Studio Pro (pid 1072) had started and served the app.

## Acceptance criteria

- [ ] The cause is found and written in Notes (where the lock is written for that copy, how long it took)
- [ ] open-app.ps1 sees the lock for ameristar-1117, or the wait is fixed, with a test
- [ ] 

## Notes
