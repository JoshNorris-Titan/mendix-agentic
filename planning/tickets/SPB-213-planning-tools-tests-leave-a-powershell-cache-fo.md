---
id: SPB-213
title: "planning tools' tests leave a PowerShell cache folder where they run"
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

# SPB-213 — planning tools' tests leave a PowerShell cache folder where they run

## Context

From SPB-131 and SPB-128 (2026-12-18). Running planning/tools/*.test.mjs (and some plugin tests) leaves Microsoft\Windows\PowerShell\ModuleAnalysisCache in the folder they're run from; one was committed by accident on an agent branch (kept out of main by a squash merge). /Microsoft/ is now in .gitignore, which only hides it. Something runs PowerShell with LOCALAPPDATA or HOME pointing at the current folder.

## Acceptance criteria

- [ ] The test or helper that sets LOCALAPPDATA/HOME to the working folder is found and fixed so the cache isn't written there
- [ ] A full planning/tools and plugin test run leaves no Microsoft folder in the repository
- [ ] 

## Notes
