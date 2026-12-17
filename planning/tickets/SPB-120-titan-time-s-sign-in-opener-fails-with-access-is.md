---
id: SPB-120
title: "Titan Time's sign-in opener fails with 'Access is denied' after an unclean restart"
type: bug
status: in-progress
priority: P2
epic: 
estimate: 
assignee: josh
labels: [studio-box, launch]
depends_on: []
requested_by: 
---

# SPB-120 — Titan Time's sign-in opener fails with 'Access is denied' after an unclean restart

## Context

On 2026-12-11 after studio-box's crash, the sign-in Studio Pro for Titan Time (Open Studio Pro (Titan Time) task, open-1112.ps1) never opened the app: 'Oops! Access is denied' from FileLocker.IsLocked calling Process.HasExited on the stale App.mpr.lock's PID. Closed by hand; no lock left. Details: planning/reviews/orchestration-evidence/titan-time-oops-2026-12-11.txt. The opener (and the suite's launchers) could clear a stale lock whose PID isn't a running Studio Pro before starting.

## Acceptance criteria

- [ ] The opener (and, if it shares the path, launch-core.ps1) finds a lock file whose PID isn't a running studiopro.exe, says so, and removes it before starting
- [ ] A test or a stand-in run shows a stale lock no longer stops the open; a live lock is still refused

## Notes
