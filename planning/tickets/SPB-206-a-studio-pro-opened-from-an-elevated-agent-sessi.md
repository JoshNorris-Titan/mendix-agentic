---
id: SPB-206
title: A Studio Pro opened from an elevated agent session blocks the sign-in opener
type: bug
status: in-review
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

- [x] Agent launches on the studio boxes open Studio Pro at normal level (for example through the box's own scheduled task, or a de-elevated start), or the reason they can't is written down
- [x] A normal-level launch beside an agent-opened Studio Pro is shown to work, or the refusal names the fix
- [x] The token is in no event log or leftover file after a launch, shown live

## Notes
- 2026-12-18 (released in mendix-agentic 2.36.0): AC1 — `launch-core.ps1` Start-StudioProProcess: from an elevated session Task Scheduler runs studiopro.exe itself as a one-off task at the user's normal level, removed at once; no PowerShell command line or event log carries the arguments or token. Falls back to the elevated start with a warning when the user has no session, the task can't be made, a % is in the arguments, or it doesn't run in 30 s; a late start is named, never started twice; orphan tasks from a killed launcher are removed. Live re-proof (`SPB-206-evidence/live-reproof.txt`): throwaway opened at Medium from a High session; its real token 0 hits in Windows PowerShell, PowerShell/Operational, System, Application, Security logs and C:\Windows\System32\Tasks (TaskScheduler/Operational is off); closed with close-app.ps1; Titan Time untouched.
- AC2 — `normal-level-launch.txt`: a Medium-level launch read the agent-opened Studio Pro and opened throwaway-1126-b beside it; the "version can't be read" refusal names elevation and the fix (tested). The real sign-in task wasn't run beside it (Titan Time stayed open).
- Security: the first version put the token in the Windows PowerShell event log (readable by interactive users) via -EncodedCommand; found by the review before merge, fixed; the one token logged belonged to a throwaway since closed, its token file since rewritten, and the log has wrapped.
- Review: three fresh rounds (token in the event log; late start after timeout; no-session case; then a no-session crash under ErrorActionPreference Stop, orphan tasks, late-start matching, % expansion); the orchestrator re-ran the no-session probe on the final code. Known limit: with another user at the screen it waits 30 s before falling back.
