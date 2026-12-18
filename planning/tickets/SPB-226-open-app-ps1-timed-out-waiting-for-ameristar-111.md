---
id: SPB-226
title: "open-app.ps1 timed out waiting for ameristar-1117's lock file though Studio Pro had started"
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

# SPB-226 — open-app.ps1 timed out waiting for ameristar-1117's lock file though Studio Pro had started

## Context

From SPB-118 (2026-12-18). Opening the 11.17 proof copy spb-072-proof (apps.json ameristar-1117, port 7800) with planning/tools/open-app.ps1 reported a timeout waiting for the .mpr.lock although that Studio Pro (pid 1072) had started and served the app.

## Acceptance criteria

- [x] The cause is found and written in Notes (where the lock is written for that copy, how long it took)
- [x] open-app.ps1 sees the lock for ameristar-1117, or the wait is fixed, with a test
## Notes

2026-12-18, wave 4 (planning tools; shipped alongside mendix-agentic 2.38.0). Evidence: planning/reviews/SPB-226-evidence/ (cause.txt, open-app-run-2026-12-18.txt, watch-lock.txt, review-probe-after-fix.txt, round2-probe-lock-wait.txt).
- Cause: the lock is written next to the .mpr as for any app (C:\Users\Josh\Mendix\spb-072-proof\ameristar\App.mpr.lock, by the studiopro pid); it was late, not missing. In SPB-118's run 11.17's log shows start 08:59:22, MCP 09:02:22, started 09:04:50, app open 09:05:30: about 6 min 08 s against open-app.ps1's fixed 5 minutes (nearly 3 minutes loading extensions).
- Fix: lock-wait.ps1 (Wait-FreshLock, Wait-AppLock); -LockWaitMinutes from the launch, default 10, at most 15 (fits the port guard); ends ~30 s after this launch's Studio Pro is gone; sign-in click lasts the whole wait; one-line refusals. Same launch today: lock 31 s after the launch. Tests in open-app.test.mjs (planning 66/66 on main).
- Commits 29b26af, e902451, 0bf60b4; two no-context review rounds. Follow-up SPB-227 (the suite launcher) done in the same release.

