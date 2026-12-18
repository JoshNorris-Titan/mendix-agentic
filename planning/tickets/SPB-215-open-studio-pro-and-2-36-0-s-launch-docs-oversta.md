---
id: SPB-215
title: "Open-studio-pro and 2.36.0's launch docs overstate the normal-level start"
type: chore
status: done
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

- [x] SKILL.md says it doesn't block a normal-level launcher unless it fell back to an elevated start, which it warns about
- [x] Test-UserSignedIn's comment says one thing for another user at the screen, matching a test with a fake query.exe
- [x] Shipped in the next suite release

## Notes
- 2026-12-18: shipped in mendix-agentic 2.37.0 (tag mendix-agentic--v2.37.0 = bf656f4, release branch moved to it, checked with git ls-remote).
- 2026-12-18 (wave 3): merged 39a5ee9 (423d535). open-studio-pro SKILL.md (~46-50) says the one-off task start doesn't block a normal-level launcher unless it fell back to an elevated start (no session, task not made or started, a `%`, the 30 s timeout), which launch-core.ps1 warns about; a test pins the wording and that the warning exists. Same overstatement fixed in planning/tools/open-app.ps1's comment. Test-UserSignedIn's comment: this user's session -> $true; 'No User exists' or exit 0 with only others -> $false; another user listed, exit 1, no 'No User exists' -> $null; fake query.exe test covers 'other' and 'other0'. No-context review: met (reviewer note: the real query.exe exits 1 even when it lists this user, harmless as this-user is matched first).
