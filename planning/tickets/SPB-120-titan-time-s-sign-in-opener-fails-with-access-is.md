---
id: SPB-120
title: "Titan Time's sign-in opener fails with 'Access is denied' after an unclean restart"
type: bug
status: in-review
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

- [x] The opener (and, if it shares the path, launch-core.ps1) finds a lock file whose PID isn't a running studiopro.exe, says so, and removes it before starting
- [x] A test or a stand-in run shows a stale lock no longer stops the open; a live lock is still refused

## Notes
- 2026-12-17 (merged 72b64d7, released in 2.35.0): AC1 — launch-core.ps1 Get-LockState / Remove-StaleLock: a lock naming a process that isn't running or isn't Studio Pro, or empty / zero-filled, is reported `stale lock: removed …` and removed just before the start, in every launcher path (open-studio-pro, autonomous open-app, revive, planning open-app). The sign-in opener runs the installed suite's launcher, so it gets this from the release Titan Time installs.
- AC2 — `test/stale-lock.test.mjs` with a stand-in Studio Pro that treats the lock like 11.12.6's FileLocker: a stale lock (including one naming a process that answers "Access is denied") no longer stops the open; a live lock, an unreadable one, or one a running Studio Pro names by any path form is refused and kept. Fails on 5e0a786 (`SPB-120-evidence/tests-on-old-launch-core.txt`, `review2-new-tests-on-a1a96b7.txt`); passes now (`review2-stale-lock-tests.txt`).
- Review: three rounds (empty locks, 8.3/relative paths, WMI failures, quoting); fixed and re-checked by the orchestrator. Not live: the stale-lock removal itself wasn't run on a real crash leftover.
