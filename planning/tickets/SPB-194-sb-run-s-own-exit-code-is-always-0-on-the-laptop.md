---
id: SPB-194
title: "sb-run's own exit code is always 0 on the laptop"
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

# SPB-194 — sb-run's own exit code is always 0 on the laptop

## Context

From SPB-149 (2026-12-17). C:\Users\Josh\sb-run.ps1 on the laptop always exits 0, even on a timeout, a killed task or a failing script, so a caller over SSH can only read its last line (sb-run exit: N, timed out, or ended without an exit file). Every caller today reads the line, so nothing is broken; a real exit code would let scripts check $? or the SSH exit status. Changing it needs a look at callers first (none found on the laptop in SPB-149).

## Acceptance criteria

- [x] sb-run exits with the script's exit code (1 for a script that failed without one, a distinct code for a timeout and for a task that ended without an exit file), and its final line is unchanged
- [x] Its callers are checked first and still work
- [x] The codes are written at the top of the script, and the laptop is left with no throwaway files or sb-run tasks

## Notes
- 2026-12-18 (autonomous session): `C:\Users\Josh\sb-run.ps1` on the laptop, SHA E4EF5A9638959A3EAE1F6FE34AB4CD354AF6C70ABB800C8AAE5A9F2E9DAAECD1 (backups `.2026-12-18-spb194.bak` = the SPB-149 version F3468BF7…, `.2026-12-18-spb194-r1.bak` = revision 1). Copy in `planning/reviews/SPB-194-evidence/sb-run.ps1`.
- AC1 — codes, written at the top of the script: the script's own code; 1 for a script that failed without one (throw, missing script); -1 when the script's process was killed; 124 for a timeout (also -TimeoutMin 0); 125 for a task that ended without an exit file; a nonzero code whose low byte is 0 (256, -256) exits 1, because SSH keeps only 8 bits; the last line is unchanged and stays the reliable result. All cases ran on the laptop and over SSH (`SPB-194-evidence/sb-run-tests.txt`). Orchestrator re-check over SSH: a script exiting 256 printed `sb-run exit: 256`, ssh status 1, no tasks or files left.
- AC2 — callers: a full walk of `C:\Users\Josh` (unreadable folders skipped, not fatal), scheduled tasks, shortcuts and 6,395 transcripts found nothing that runs sb-run or reads its exit status (only docs, evidence copies and a diagnostic, `C:\Users\Josh\sb\win.ps1`, that never runs it). studio-box-1 couldn't be searched (its SSH key is refused). Callers using `-Command` get 1 for any failure and must add `; exit $LASTEXITCODE` (in the header).
- Review: two fresh no-context rounds; round 1's two findings (256 arriving as 0, a caller search cut short by unreadable folders) fixed.
