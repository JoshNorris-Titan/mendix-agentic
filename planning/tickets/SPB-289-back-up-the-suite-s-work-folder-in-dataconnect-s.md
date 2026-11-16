---
id: SPB-289
title: "Back up the suite's work folder in DataConnect's external backup"
type: task
status: ready
priority: P3
epic: SPB-097
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-289 — Back up the suite's work folder in DataConnect's external backup

## Context

Found by SPB-288's fresh-context review (2026-11-15). The suite writes its working files (work/plans/<TICKET>.md, Gate 1 pages, hand-off notes) to work\ in the workspace. DataConnect's backup.ps1 and restore.ps1 in C:\Users\Josh\dataconnect-agentic-config leave work\ out of their dirs list, so after a re-download a parked ticket's plan and hand-off notes are gone. Purchasing's backup got the fix in SPB-288 (commit 390d561 in purchasing-agentic-config). Josh asked for this ticket on the SPB-288 evidence page.

## Acceptance criteria

- [ ] `backup.ps1` and `restore.ps1` in `C:\Users\Josh\dataconnect-agentic-config` list `work` among their folders
- [ ] `backup.ps1` is re-run and the change committed in that repo

## Notes
