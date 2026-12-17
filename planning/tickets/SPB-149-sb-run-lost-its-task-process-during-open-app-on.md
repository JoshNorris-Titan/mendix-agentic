---
id: SPB-149
title: sb-run lost its task process during open-app on the laptop
type: bug
status: done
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

- [x] Either reproduced and fixed in sb-run.ps1 (for example: log the task's own exit and Task Scheduler's last
      result, and write the exit file from a `finally`), or closed as not reproduced after five sb-run launches
- [x] sb-run reports a task that ended without an exit file at once, not after the timeout

## Notes

- Evidence of the one occurrence: `planning/reviews/SPB-077-evidence/save-all-11.12.2.txt`, step 1.
- 2026-12-17 (autonomous session): **reproduced and fixed.** Cause: the old sb-run sent the script's output to its log with `*>&1`,
  so under `$ErrorActionPreference = 'Stop'` (open-app.ps1 sets it) the first native command that wrote to stderr, or a throw,
  stopped the script before the exit-file line, and the error never reached the log. Reproduced with the old script and a stand-in
  (log stopped, no exit file, "timed out after 1 min" after 127 s). What wrote to stderr on 2026-12-11 is still unknown; it will now
  appear in the log.
- Fix (laptop `C:\Users\Josh\sb-run.ps1`, SHA-256 F3468BF7…62FC, copy in `planning/reviews/SPB-149-evidence/sb-run.ps1`): the task
  runs a generated runner that starts the script in its own process, logs its output and errors unbuffered through one pipe, stops it
  at the time limit itself (Task Scheduler's limit is TimeoutMin + 2 as a backstop), and writes the exit file from a `finally`; sb-run
  watches the task's state as well as the exit file and prints `sb-run task: last result …` before its final line. Backups beside it:
  `sb-run.ps1.2026-12-17.bak` (original), `-r1.bak`, `-r2.bak`.
- AC1 evidence: `SPB-149-evidence/sb-run-tests.txt` (REVISION 3): five launches in a row each `sb-run exit: 7`; the stderr stand-in
  runs to the end (`exit: 1`); throw, missing script, syntax error and an unmet `#requires` all `exit: 1` with their messages; a .cmd
  gives `from cmd`, `exit: 4` as before.
- AC2 evidence: the task's process killed at 9 s is reported 9.1 s after the kill ("the task ended without an exit file after 12 s
  (last result 0xFFFFFFFF)"), with the script's output so far kept; the script's process killed gives `exit: -1` 6.6 s after.
- Review: fresh no-context reviewer, three rounds (r1: time limit lost when sb-run dies, exit 0 for missing/unparsable script, log held
  by a child, one failed Task Scheduler query ended the wait; r2: output lost when the task was killed, #requires exit 0, .cmd refused,
  -TimeoutMin 0, grace race, parent-PID reuse). All fixed. Orchestrator re-ran the reviewer's probes on the final script:
  `SPB-149-evidence/orchestrator-recheck-r3.txt` (killed task keeps both lines; sb-run killed → script stopped at the limit, all three
  processes gone; nothing left).
- Known limits (in the script's header): a task that never starts (nobody signed in) waits out the timeout; output a helper writes more
  than ~3 s after the script exits isn't kept; if the runner's own process is killed while nobody waits, the script runs on.

