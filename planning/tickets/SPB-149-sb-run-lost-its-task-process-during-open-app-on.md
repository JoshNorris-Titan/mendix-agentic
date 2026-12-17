---
id: SPB-149
title: sb-run lost its task process during open-app on the laptop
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

# SPB-149 — sb-run lost its task process during open-app on the laptop

From SPB-077 (2026-12-11). `C:\Users\Josh\sb-run.ps1` on the laptop runs a script as a one-off scheduled task in Josh's
desktop session so SSH work can drive Studio Pro's windows. Its first run of `open-app.ps1 -App tt-proof` printed up
to `lock: tt-proof is held by studiopro pid 37852` and then the task's PowerShell was gone: no exit file was written,
and sb-run reported `timed out after 15 min`. Studio Pro, the lock and MCP were all fine (`mcp-ping 7782` answered).
Every later sb-run that day, including `open-app.ps1 -App brookfield` twice, finished normally. Not reproduced.

If it isn't looked at, a laptop session may again wait out the whole timeout on a launch that worked, and an
unfinished open-app leaves out its last checks (the MCP wait line, the side-by-side port proof).

## Acceptance criteria

- [ ] Either reproduced and fixed in sb-run.ps1 (for example: log the task's own exit and Task Scheduler's last
      result, and write the exit file from a `finally`), or closed as not reproduced after five sb-run launches
- [ ] sb-run reports a task that ended without an exit file at once, not after the timeout

## Notes

- Evidence of the one occurrence: `planning/reviews/SPB-077-evidence/save-all-11.12.2.txt`, step 1.
