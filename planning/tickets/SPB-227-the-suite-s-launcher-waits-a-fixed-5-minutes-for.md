---
id: SPB-227
title: "The suite's launcher waits a fixed 5 minutes for the lock file"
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

# SPB-227 — The suite's launcher waits a fixed 5 minutes for the lock file

## Context

From SPB-226 (2026-12-18). launch-core.ps1 Start-AppInStudioPro waits a fixed 5 minutes for the .mpr.lock. 11.17 on studio-box-2 once took about 6 min 08 s to open spb-072-proof (nearly 3 min loading extensions), so the launcher reports a timeout while Studio Pro is still opening the app. SPB-226 fixed the planning opener (open-app.ps1, -LockWaitMinutes default 10).

## Acceptance criteria

- [ ] The suite launcher waits for the lock for a set time counted from the launch, longer than 5 minutes by default, and a project can change it, with tests
- [ ] A timeout says whether the Studio Pro the launch started is still running, and the limits that contain the wait still fit

## Notes
