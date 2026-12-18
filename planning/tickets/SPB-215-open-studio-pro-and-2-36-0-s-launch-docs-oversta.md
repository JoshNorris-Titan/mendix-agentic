---
id: SPB-215
title: "Open-studio-pro and 2.36.0's launch docs overstate the normal-level start"
type: chore
status: in-progress
priority: P3
epic: 
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-215 — Open-studio-pro and 2.36.0's launch docs overstate the normal-level start

## Context

From the 2.36.0 release-notes review (2026-12-18). skills/open-studio-pro/SKILL.md (around :45-48) says the one-off task start 'never blocks a normal-level launcher like the boxes' sign-in opener'; the fallback to an elevated start (no session, task not made, a %, the 30 s timeout) still blocks, as launch-core.ps1:427's own warning says. launch-core.ps1:313-319's Test-UserSignedIn comment says both that another user at the screen gives $false and $null. The 2.36.0 changelog was corrected on main.

## Acceptance criteria

- [ ] SKILL.md says it doesn't block a normal-level launcher unless it fell back to an elevated start, which it warns about
- [ ] Test-UserSignedIn's comment says one thing for another user at the screen, matching a test with a fake query.exe
- [ ] Shipped in the next suite release
- [ ] 

## Notes
