---
id: SPB-206
title: A Studio Pro opened from an elevated agent session blocks the sign-in opener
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

# SPB-206 — A Studio Pro opened from an elevated agent session blocks the sign-in opener

## Context

From SPB-144's live proof (2026-12-17, studio-box-2). Claude Code sessions on this box run elevated (High Mandatory Level), so a Studio Pro an agent opens with open-app.ps1 is elevated too. A normal-level launcher, including the 'Open Studio Pro (Titan Time)' sign-in task, can't read an elevated process's path, so the suite refuses with 'A Studio Pro whose version can't be read is open (pid N; elevated?)'. That is the right refusal, but it means any agent-opened Studio Pro left open stops Titan Time opening at sign-in. Running the throwaway's own task (normal level) avoided it.

## Acceptance criteria

- [ ] Agent launches on the studio boxes open Studio Pro at normal level (for example through the box's own scheduled task, or a de-elevated start), or the reason they can't is written down
- [ ] A normal-level launch beside an agent-opened Studio Pro is shown to work, or the refusal names the fix
- [ ] 

## Notes
