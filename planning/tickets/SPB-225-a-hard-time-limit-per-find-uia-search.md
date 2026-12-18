---
id: SPB-225
title: A hard time limit per Find-Uia search
type: spike
status: done
priority: P3
epic: 
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-225 — A hard time limit per Find-Uia search

## Context

From SPB-118 (2026-12-18). The managed UI Automation client the scripts use has no limit we can set: a blocked window cost 138 s, and a busy WPF window gives empty answers rather than a timeout. UI Automation's COM client (UIA3) has TransactionTimeout and ConnectionTimeout; set to 3 s, FindAll failed at about 3.0 s (planning/reviews/SPB-118-evidence/hard-timeout-answer.txt, hard-timeout-spike.txt). Trigger: a real slow query seen again on 11.17, or SPB-224's fix needing it.

## Acceptance criteria

- [x] Notes say whether Find-Uia can move to the UIA3 client with a per-search limit, what it would cost (speed, differences in what it finds), and the decision
## Notes

2026-12-18, wave 4. Evidence: planning/reviews/SPB-225-evidence/notes.txt, uia3-cost.ps1, uia3-cost.txt.
- Can move: yes. The UIA3 interop can be built at run time from UIAutomationCore.dll's type library (559 ms once, 144 KB, cacheable), no SDK.
- Cost: speed the same within noise (small WPF 13.6 vs 12.0 ms; 914-element WPF 4.8 vs 5.1 s; WinForms 446 vs 636 ms); same elements found on all three windows; on a blocked window UIA3 with a 3 s limit failed at once with 0x80131505, while the managed client answered after 41 s with 6 of 9 elements. The real cost is rewriting every caller (~10 scripts and tests) to the COM types and a live re-proof on 11.12.6, 11.15.0, 11.17.0.
- Decision: not now; SPB-224 was fixed more cheaply with IsHungAppWindow. Noted in uia.ps1's limits comment (commit 0c97ed0). Follow-up SPB-228 (the same hung check inside Find-Uia).

