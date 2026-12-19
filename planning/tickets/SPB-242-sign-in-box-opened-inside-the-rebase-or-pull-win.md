---
id: SPB-242
title: "Sign In box opened inside the Rebase or Pull window isn't seen"
type: bug
status: in-progress
priority: P2
epic: 
estimate: 
assignee: josh
labels: [vc, uia]
depends_on: []
requested_by: 
---

# SPB-242 — Sign In box opened inside the Rebase or Pull window isn't seen

## Context

From SPB-203 (2026-12-18, 11.12.2 proof copy). Studio Pro opened its version-control Sign In box inside the Rebase window. ui.ps1 Get-Dialogs (lines 27-33) looks only at Studio Pro's top-level windows and the main window's direct children, so sp-merge.ps1 Finish-Combine (180-188) waited the full 300 s and said the rebase didn't finish, instead of naming the sign-in; the pull loop (288-292) uses the same lookup. Evidence: planning/reviews/SPB-203-evidence/11.12.2-run.txt, 11.12.2-pull-both-ahead-midway.png.

## Acceptance criteria


- [ ] The dialog lookup sp-merge.ps1 uses finds a Sign In box opened inside another Studio Pro window (Rebase, Pull, Commit), with a test using a stand-in window nested inside another
- [ ] A rebase or pull that meets a nested Sign In box ends promptly with the sign-in message, not a 300 s timeout blamed on the rebase
- [ ] tested-limits.md says it; the plugin tests pass

## Notes
