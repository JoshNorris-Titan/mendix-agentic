---
id: SPB-095
title: run-app.ps1 and ui.ps1 hit UI Automation FindAll timeouts on 11.17
type: bug
status: done
priority: P3
epic: 
estimate: S
assignee: josh
labels: [11.17]
depends_on: []
requested_by: 
---

# SPB-095 — run-app.ps1 and ui.ps1 hit UI Automation FindAll timeouts on 11.17

## Context

From SPB-082/SPB-049 (2026-12-10): on 11.17 both sometimes fail with a UIA FindAll timeout (0x80131505); once the app had in fact started, once a Preferences dialog was left open in the second Studio Pro. Find the slow query and bound or retry it.

## Acceptance criteria

- [x] The slow query is found and replaced: the top-menu lookup searched the whole tree (about 310-460 ms on 11.17); Find-TopMenu reads the main window's menus (about 30-85 ms)
- [x] Every UI Automation search in `run-app.ps1`, `run-app-ui.ps1` and `ui.ps1` goes through one bounded helper (75 s a try, two tries), and property reads report a timeout instead of swallowing it, with tests
- [x] Re-proven on a real 11.17.0 with main's code: start, the errors dialog read and closed through ui.ps1, and stop

## Notes

- Evidence (criterion 1): `planning/reviews/SPB-095-evidence/main-1117-menu-lookup-timing.txt` (main 1c05c75, 11.17.0): old whole-tree search 426/462/431 ms, Find-TopMenu 84/64/41 ms, same element each round; earlier `menu-lookup-timing-1117.txt` the same shape.
- Evidence (criterion 2): `real-timeout-1117-suspended.txt`: a raw FindAll threw 0x80131505 after 74.5 s; Find-TopMenu threw a named TimeoutException ("Studio Pro didn't answer UI Automation ... close any dialog, wait, and run this again"). `round3-uia-find.txt` 17/17 pass (filter reads that never answer, elements that went away, unsupported properties, Invoke-Uia, run-app's stop wording, wait time). The orchestrator re-ran reviewer D's probe-findui-2 on 5eae5b1: cases A-G pass. That probe suspended Studio Pro; studio-box crashed about 60 s later, and agents now never suspend a process.
- Evidence (criterion 3): `main-1117-notes.txt` (2026-12-11, spb-072-proof, 11.17.0, plugins unchanged 79fac2d..1c05c75): `main-1117-run-app-start.txt` reports the 'Information' errors dialog with its text, exit 1 after 24 s; `main-1117-ui-ps1-dialog.txt` read it and pressed OK, no dialogs left, exit 0; `main-1117-run-app-stop.txt` "already stopped", exit 0 after 10 s. No UIA timeout seen. CHANGELOG 2.27.0 "Studio Pro's UI scripts report a Studio Pro that doesn't answer". Shipped in mendix-agentic 2.27.0 (tag `mendix-agentic--v2.27.0` = 67face0 = `release`; `git ls-remote origin refs/heads/release` gives 67face0 on 2026-12-11). Full suite on main c203baf: 776 tests, 770 pass, 0 fail, 6 skipped (`planning/reviews/release-2.27.0/full-suite-main.txt`). Every diff was reviewed by fresh no-context reviewers and their findings fixed (`planning/reviews/orchestration-2026-12-10.md`).
- Not reproduced: the real-world trigger (a slow UIA query without a suspended process) was never seen again; noted in SPB-118. Follow-ups (Assert-Front/Front and Get-Message reads, click helpers, Find-TopMenu beyond Run, other scripts' raw FindAll, a hard per-search timeout spike): SPB-118. The proof copy's model errors: SPB-121.
