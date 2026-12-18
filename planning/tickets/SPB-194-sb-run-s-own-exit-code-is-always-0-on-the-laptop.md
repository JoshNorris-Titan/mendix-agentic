---
id: SPB-194
title: "sb-run's own exit code is always 0 on the laptop"
type: bug
status: in-progress
priority: P3
epic: 
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-194 — sb-run's own exit code is always 0 on the laptop

## Context

From SPB-149 (2026-12-17). C:\Users\Josh\sb-run.ps1 on the laptop always exits 0, even on a timeout, a killed task or a failing script, so a caller over SSH can only read its last line (sb-run exit: N, timed out, or ended without an exit file). Every caller today reads the line, so nothing is broken; a real exit code would let scripts check $? or the SSH exit status. Changing it needs a look at callers first (none found on the laptop in SPB-149).

## Acceptance criteria

- [ ] sb-run exits with the script's exit code (1 for a script that failed without one, a distinct code for a timeout and for a task that ended without an exit file), and its final line is unchanged
- [ ] Its callers are checked first and still work
- [ ] 

## Notes
