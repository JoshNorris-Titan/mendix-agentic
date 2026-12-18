---
id: SPB-224
title: The sign-in check says no box when Studio Pro is busy
type: bug
status: done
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

- [x] sign-in-box.ps1 answers failed (not absent) for a Studio Pro whose UI thread is blocked, shown with the WPF test window from SPB-118's review probe
- [x] A responsive window with and without the box still gives the right answer, with tests
## Notes

2026-12-18, wave 4, shipped in mendix-agentic 2.38.0. Evidence: planning/reviews/SPB-224-evidence/ (blocked-window-proof.txt/.ps1, tests.txt, tests-review-fix.txt, review-s6-after-fix.txt).
- sign-in-box.ps1 asks user32 IsHungAppWindow about Studio Pro's visible windows before and after the look (no UI Automation, nothing sent) and answers ok:false when one isn't responding or the process exited during the look. With SPB-118's WPF window (now test/fixtures/blocked-wpf-window.ps1): blocked 7 s before, old script said signIn:false after 46.5 s, new says failed in 1.4 s; blocked 1 s before, old false after 61 s, new failed.
- Responsive window with and without the box: present / absent, live tests in sign-in-box.test.mjs (17/17 on main).
- Commits 445a309, d209f05; no-context review (probes S1-S7). Known limits in the script header, tested-limits.md and the CHANGELOG.

