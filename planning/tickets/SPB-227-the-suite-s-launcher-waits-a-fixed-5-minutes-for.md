---
id: SPB-227
title: "The suite's launcher waits a fixed 5 minutes for the lock file"
type: bug
status: done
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

- [x] The suite launcher waits for the lock for a set time counted from the launch, longer than 5 minutes by default, and a project can change it, with tests
- [x] A timeout says whether the Studio Pro the launch started is still running, and the limits that contain the wait still fit

## Notes

2026-12-18, wave 4, shipped in mendix-agentic 2.38.0. Evidence: planning/reviews/SPB-227-evidence/ (summary.txt, affected-tests.txt, round2-probe-*.txt).
- launch-core.ps1 Start-AppInStudioPro waits launch.lockWaitMinutes (default 10, 1-15 in mendix-project.json, warned and 10 otherwise) from the launch; both launchers pass it; success and timeout messages say how long and whether this launch's Studio Pro runs; ends ~30 s after it stops. Port guard 570 -> 1170 s, second launch's launch-lock wait 600 s -> 30 min (hold at most ~26 min), revive appLock 303 -> 903 s, revive reopen and open-on-start lock 30 -> 40 min; docs updated. Tests: stale-lock, side-by-side (budget), open-studio-pro, settings, revive, open-on-start (132 pass).
- Commits 1fbc290, 9937bd4; two no-context review rounds.

