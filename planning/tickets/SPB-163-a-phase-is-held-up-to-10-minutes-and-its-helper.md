---
id: SPB-163
title: A phase is held up to 10 minutes, and its helper leaks, when its session leaves a background command running
type: bug
status: in-progress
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

- [ ] A phase whose session ends its turn while a background command it started is still running moves on within seconds of the session's result, not at the 10-minute background limit
- [ ] What that background command left running (the shot daemon's npm, node and Chromium tree) is stopped when the phase ends and named in the phase's `leftRunning`; Studio Pro, the review page server and hooks are still kept
- [x] A test reproduces it with a stand-in session that backgrounds a command through a shell that exits at once, and the run moves on and names the leftover
- [ ] Proven once with a real `claude -p` session on spb-starter or a proof copy (the SPB-134 follow-up, `planning/reviews/spb-134-evidence/followup.ps1`, is the recipe)

## Notes

SPB-134 (2026-11-04): Josh chose to keep SPB-134 blocked on this ticket; its AC3 closes when this ticket's real rerun (the last criterion) passes, so record that rerun's evidence on SPB-134 too.

**Gate 1 (2026-11-04):** `planning/reviews/spb-163-gate-1.html`, waiting for Josh.

Gate 1 approved by Josh (2026-11-04): "go, all recommended" (10 s after the session's result, then it is ended; each session runs in its own job object so nothing it starts escapes; an ended session counts by its own result, with a note in the record).
