---
id: SPB-224
title: The sign-in check says no box when Studio Pro is busy
type: bug
status: in-progress
priority: P2
epic: 
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-224 — The sign-in check says no box when Studio Pro is busy

## Context

From SPB-118's review probe (2026-12-18). Against a WPF window whose UI thread was blocked for 150 s (no process suspended), the managed UI Automation client gave empty answers instead of timing out: a search inside the window gave 0 after 5 s, and sign-in-box.ps1 reported signIn false with no windows after 46 s while the box was there. Its contract is 'failed, never absent'. Find-Uia can't see an empty answer as a timeout. Possible fixes: check user32 IsHungAppWindow on the process's windows before and after the look and answer ok:false when hung (no UI Automation, sends nothing to the window), or use the UIA3 client with TransactionTimeout (planning/reviews/SPB-118-evidence/hard-timeout-answer.txt). Evidence: planning/reviews/SPB-118-evidence/review-probe/.

## Acceptance criteria

- [ ] sign-in-box.ps1 answers failed (not absent) for a Studio Pro whose UI thread is blocked, shown with the WPF test window from SPB-118's review probe
- [ ] A responsive window with and without the box still gives the right answer, with tests
- [ ] 

## Notes
