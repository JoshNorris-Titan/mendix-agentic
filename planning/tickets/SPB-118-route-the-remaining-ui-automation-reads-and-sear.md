---
id: SPB-118
title: Route the remaining UI Automation reads and searches through the bounded helpers
type: task
status: in-review
priority: P3
epic: 
estimate: 
assignee: josh
labels: [suite, 11.17]
depends_on: []
requested_by: 
---

# SPB-118 — Route the remaining UI Automation reads and searches through the bounded helpers

## Context

Follow-ups from SPB-095 (2.27.0), which bounded run-app.ps1, run-app-ui.ps1 and ui.ps1's searches with Find-Uia/Read-Uia. Left: Assert-Front and Front's reads; Get-Message and the click helpers' reads; Find-TopMenu was checked only for Run on 11.17; other scripts still make raw FindAll calls (sp-merge.ps1 and others). The real-world trigger of the 11.17 timeout (a slow UIA query without a suspended process) was never reproduced; if it is seen again, capture what was open. Also a spike: whether a hard per-search timeout is possible (never by suspending a process: that crashed studio-box on 2026-12-10).

## Acceptance criteria

- [x] Assert-Front, Front, Get-Message and the click helpers read through Read-Uia, with tests
- [x] Find-TopMenu is checked against every top menu the scripts use on 11.17 (evidence in Notes)
- [x] No script under the plugin makes a raw FindAll/FindFirst outside the helpers (a test pins it)
- [x] The hard per-search timeout question has a written answer in Notes (possible or not, and how), without suspending any process

## Notes
- 2026-12-18 (wave 3): merged b225a4f (10e08a3, review fixes 6c6bf9f). Helpers in new `skills/autonomous/scripts/uia.ps1`, loaded by ui.ps1, run-app-ui.ps1, close-app.ps1, lib/sign-in-box.ps1. (1) Get-Message, Test-ClickPoint, Click-At, Click-El, Line read through Read-Uia; FromPoint/GetParent/RuntimeId through Get-UiaAt/Get-UiaParent/Get-UiaId; menu open state through Read-Uia. **Assert-Front and Front ask Windows** (GetWindowThreadProcessId, can't hang) instead of reading through UI Automation: stronger than the criterion's wording. Tests in uia-find.test.mjs. (2) Find-TopMenu on 11.17.0 (spb-072-proof, pid 1072): File, Run, Version Control each found in the menu bar 3/3, 21-568 ms vs 264-9575 ms whole-tree (`SPB-118-evidence/top-menus-1117.txt`). (3) Every raw FindAll/FindFirst goes through Find-Uia; a pin test catches any case, quoted, `.Invoke` and value forms, and allows exactly one line in uia.ps1 plus the UIA3 probe line (`pin-bypass.txt`: each bypass form fails it). (4) Hard limit: not with the managed client (waited 138 s); possible with UIA3 TransactionTimeout (failed at 3.0 s) or a worker thread (`hard-timeout-answer.txt`, `hard-timeout-spike.txt`); spike filed as SPB-225. No-context review: met; findings (weak pin, nested-search retries, Read-Uia on null, unbounded click calls) fixed; nested search now 3 tries not 6. Changed tests 133/133. New finding from the probe: busy WPF window gives empty answers, sign-in check says absent -> SPB-224. open-app lock-file timeout -> SPB-226.
