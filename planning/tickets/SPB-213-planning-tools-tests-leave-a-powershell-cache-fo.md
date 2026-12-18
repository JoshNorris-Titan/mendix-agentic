---
id: SPB-213
title: "planning tools' tests leave a PowerShell cache folder where they run"
type: chore
status: in-review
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

- [x] The test or helper that sets LOCALAPPDATA/HOME to the working folder is found and fixed so the cache isn't written there
- [x] A full planning/tools and plugin test run leaves no Microsoft folder in the repository

## Notes
- 2026-12-18 (wave 3): merged 4bc1308 (c06991e). Cause: open-app/close-app/studio-box tests point USERPROFILE at a fixture with no AppData\Local (or `C:rel`, `\foo`, empty); Windows PowerShell 5.1 then writes `Microsoft\Windows\PowerShell\ModuleAnalysisCache` relative to its start folder. Fix: `PSModuleAnalysisCachePath` set inside the fixture, open-app dry runs start in the fixture, the drive-less case points inside it. `node --test planning/tools/*.test.mjs` on main after merge: 59/59; reviewer's run of the three files from an empty folder left it empty; no plugin test sets USERPROFILE for PowerShell. Known limit (review): the `C:rel` case assumes TEMP is on C:. Leftover `C:\foo\AppData` predates the fix (Josh may delete).
