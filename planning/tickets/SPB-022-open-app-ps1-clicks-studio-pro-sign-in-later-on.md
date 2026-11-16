---
id: SPB-022
title: open-app.ps1 clicks Studio Pro Sign In Later on its own
type: task
status: done
priority: P3
epic: 
estimate: 
assignee: josh
labels: [tooling]
depends_on: []
requested_by: 
---

# SPB-022 — open-app.ps1 clicks Studio Pro Sign In Later on its own

## Context

Every throwaway launch on 2026-11-16 stopped at Studio Pro's Sign In window until an agent clicked Sign In Later through UI Automation. A working script was used in the SPB-016 and SPB-017 live runs. Fold it into open-app.ps1 so unattended opens don't stall.

## Acceptance criteria

- [x] `planning/tools/open-app.ps1` waits for the Studio Pro "Sign In" window after launch and clicks "Sign In Later" through UI Automation; when no such window appears it carries on as before.
- [x] Proven by opening the throwaway with `open-app.ps1 -App throwaway` with no other help: it reaches the open app and MCP answers. Output saved under `planning/reviews/spb-022-evidence/`.
- [x] Studio Pro closed afterwards.

## Notes

### Evidence (2026-11-16)
- open-app.ps1 clicks "Sign In Later" only on a window titled exactly "Mendix Studio Pro - Sign In", owned by a Studio Pro of the launched version that was not running before launch; tried in both the lock wait and the MCP wait (up to 9 min); any UI Automation error counts as not clicked. No window: behaves as before.
- `powershell -File planning\tools\open-app.ps1 -App throwaway`, no other help: "sign-in: clicked Sign In Later (studiopro pid 23564)", lock held by 23564, MCP appOpen:true. Output: planning/reviews/spb-022-evidence/open-app-run.txt. pid 23564 closed afterwards; the other two Studio Pros (11.12.2) untouched.
- Fresh no-context review of ebb83b0/785d2a7: 4 findings (helper error could abort run, exact title, late window, CLAUDE.md command) fixed in 15191db (parse: 0 errors). The click was proven live on ebb83b0; 15191db not re-run live.
