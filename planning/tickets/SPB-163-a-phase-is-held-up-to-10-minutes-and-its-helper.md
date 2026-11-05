---
id: SPB-163
title: A phase is held up to 10 minutes, and its helper leaks, when its session leaves a background command running
type: bug
status: done
priority: P1
epic: SPB-097
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-163 — A phase is held up to 10 minutes, and its helper leaks, when its session leaves a background command running

## Context

Found on SPB-134's follow-up (2026-11-04, spb-starter, suite 1.11.2 from the repository). A real unattended session started through session.ps1 exactly as kickoff.ps1 -Print does ran the mirror's shot daemon with the Bash tool's run_in_background (npm run shot -- --serve), took one shot through it and ended its turn at 22:06:58Z. Two things went wrong. (1) claude -p did not exit: it stays alive while a background task runs, and only at its 10-minute background limit (22:16:48Z) killed the task, gave the model another turn (a task notification) and wrote a second result line. session.ps1 waits for the process to exit, so a run.mjs phase would have been held about 10 minutes. (2) Killing the task stopped only its bash shell: the daemon's npm, node and Chromium tree lived on, and session.ps1 printed no 'left running' line for it (its starter, a bash that came and went between two 2 s looks, is the gap SPB-113 accepted; here it is the normal way the Bash tool backgrounds a command). Evidence: planning/reviews/spb-134-evidence/ (followup-hang-processes.txt, followup-session-ps1-output.txt, session-logs.txt, followup.ps1); log C:\Users\Josh\Mendix\spb-starter\.claude\state\autonomous\kickoff\SPB-134-followup-20261104-160633.jsonl. The three real phases of SPB-134-proof left nothing running and moved on 1.4 to 1.9 s after their logs ended, so this needs a session that backgrounds a command.

## Acceptance criteria

- [x] A phase whose session ends its turn while a background command it started is still running moves on within seconds of the session's result, not at the 10-minute background limit
- [x] What that background command left running (the shot daemon's npm, node and Chromium tree) is stopped when the phase ends and named in the phase's `leftRunning`; Studio Pro, the review page server and hooks are still kept
- [x] A test reproduces it with a stand-in session that backgrounds a command through a shell that exits at once, and the run moves on and names the leftover
- [x] Proven once with a real `claude -p` session on spb-starter or a proof copy (the SPB-134 follow-up, `planning/reviews/spb-134-evidence/followup.ps1`, is the recipe)

## Notes

SPB-134 (2026-11-04): Josh chose to keep SPB-134 blocked on this ticket; its AC3 closes when this ticket's real rerun (the last criterion) passes, so record that rerun's evidence on SPB-134 too.

**Gate 1 (2026-11-04):** `planning/reviews/spb-163-gate-1.html`, waiting for Josh.

Gate 1 approved by Josh (2026-11-04): "go, all recommended" (10 s after the session's result, then it is ended; each session runs in its own job object so nothing it starts escapes; an ended session counts by its own result, with a note in the record).

**Evidence (2026-11-04), suite 1.11.3, page `planning/reviews/spb-163-evidence.html`, files in `planning/reviews/spb-163-evidence/`:**
- AC1: real `claude -p` session through `session.ps1` (recipe `rerun.ps1`, the SPB-134 follow-up's): log's last write (its result) 22:49:18.7Z, `session.ps1` returned 22:49:35.3Z, 16.6 s, printing `session ended by the run: 11 s after its result` (`rerun-3-final-output.txt`). The SPB-134 follow-up was held 10 minutes.
- AC2: the same run stopped and named the daemon's whole tree: the Bash tool's two bash shells, npm's two bash and node, cmd, `node scripts/shot.mjs --serve` and three `chrome-headless-shell.exe`; a look 3 s later found none of them. Kept processes are proven by tests (`phase-exit.test.mjs`): the review page server and the suite's and personal hooks are kept and named as kept, and a kept process outlives the node run that started the phase (test 13). No Studio Pro was open in the real run.
- AC3: `phase-exit.test.mjs` tests 9 to 14 (a stand-in that backgrounds a command through `cmd /c start /b` and stays alive after its result; error result exits 1; a new turn clears the wait; a background task's news alone doesn't; what is kept outlives the runner). Full suite 208/208.
- AC4: three real runs (`rerun-1-nested-job-output.txt` on a first version, `rerun-2-output.txt`, `rerun-3-final-output.txt` on the final code); logs `SPB-163-rerun-*.jsonl` parse to the end, 0 bad lines, one `result` line each (success).
- Reviews (fresh subagents, no context): the first found the job made inside node's kill-on-close job would kill what is kept when run.mjs exits (confirmed with a probe, fixed: only the session goes in a job of its own, test 13), plus Add-Type failure not falling back, an unstoppable session not reported, and substring result matching (all fixed). The second found no bugs; fixed its risks: background-task system lines no longer clear the wait (test 14), any `git*.exe` is kept; documented that an ended session skips SessionEnd hooks.

Evidence page approved by Josh (2026-11-04): "approved, all recommended" (close SPB-163 and SPB-134; tests are enough proof that Studio Pro is kept, the next real hands-off run will show it).
