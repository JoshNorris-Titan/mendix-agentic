---
id: SPB-022
title: open-app.ps1 clicks Studio Pro Sign In Later on its own
type: task
status: in-progress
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

- [ ] `planning/tools/open-app.ps1` waits for the Studio Pro "Sign In" window after launch and clicks "Sign In Later" through UI Automation; when no such window appears it carries on as before.
- [ ] Proven by opening the throwaway with `open-app.ps1 -App throwaway` with no other help: it reaches the open app and MCP answers. Output saved under `planning/reviews/spb-022-evidence/`.
- [ ] Studio Pro closed afterwards.

## Notes
