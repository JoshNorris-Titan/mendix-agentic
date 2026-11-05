---
id: SPB-134
title: "Prove on a real hands-off run that a phase's leftovers are stopped and recorded"
type: task
status: done
priority: P2
epic: SPB-097
estimate: S
assignee: josh
labels: []
depends_on: [SPB-127, SPB-163]
requested_by: 
---


# SPB-134 — Prove on a real hands-off run that a phase's leftovers are stopped and recorded

## Context

SPB-113 (mendix-agentic 1.8.1) was proven with stand-in sessions only (test/phase-exit.test.mjs). On the first real run after the 1.8.1 release (spb-starter or a proof copy, a ticket whose Phase B starts the mirror's dev server), check: Phase B moves on within seconds of its session's result, <ticket>-run.json's phase B has leftRunning naming the vite process as stopped, the async backup-push hook (if backup.autoPush) and Studio Pro are kept, and the session log is complete stream-json.

## Acceptance criteria

- [x] A real hands-off run on suite 1.9.0 or later (spb-starter or a proof copy, never a real checkout) runs a ticket whose Phase B starts the mirror's dev server
- [x] Phase B moves on within seconds of its session's result (timestamps from the run log)
- [x] `<ticket>-run.json`'s phase B `leftRunning` names the vite process as stopped, and Studio Pro and the backup-push hook (if `backup.autoPush`) were kept running
- [x] The phase's session log is complete stream-json (it parses to the end, with its result line)

## Notes

Groomed at SPB-127 close-out (2026-11-04): 1.9.0 is released, so this can run on the next real hands-off run.

**Gate 1 (2026-11-04):** `planning/reviews/spb-134-gate-1.html`, waiting for Josh. Suite on main is 1.11.2 (the run loads it from the repository); spb-starter has no `backup` block, so `backup.autoPush` is its default, off.

Gate 1 approved by Josh (2026-11-04): "go, all recommended" (screen-change practice ticket I write; Titan Time left open; backup push off, its check not applicable).

**Evidence (2026-11-04), page `planning/reviews/spb-134-evidence.html`, files in `planning/reviews/spb-134-evidence/`:**
- AC1: practice ticket `SPB-134-proof` (help line on the Accounts screen) run hands-off on spb-starter with `run.mjs SPB-134-proof --branch`, suite 1.11.2 from the repository (`loadPlugin`). Outcome `done: ticket/SPB-134-proof pushed at 724564fca0` (`run-output.txt`, `SPB-134-proof-run.json`). Its Phase B took the screenshots, but `npm run shot` now runs its own short-lived server (since the SPB-126 engine merge), so the session never started a standalone dev server as SPB-079's did.
- AC2: each phase ended 1.4 s (A), 1.9 s (B), 1.7 s (C) after its session log's last write (`session-logs.txt`).
- AC3 (not met): every phase's `leftRunning` is `[]`, because nothing was left; Studio Pro was kept (pid 16024 through A to C, until the commit closed it); `backup.autoPush` off, not applicable. Josh chose a follow-up (option 1): one real `claude -p` session through `session.ps1`, as `kickoff.ps1 -Print` starts it, that started the shot daemon with the Bash tool's `run_in_background` and ended its turn (`followup.ps1`). It failed: `claude -p` stayed alive 10 minutes until its background limit, and the daemon's tree survived with no `left running` line (`followup-hang-processes.txt`, `followup-session-ps1-output.txt`). Stopped by hand afterwards (`taskkill /PID 33788 /T`). Filed SPB-163.
- AC4: all three phase logs parse to the end, 0 bad lines, last line the `result` (153, 138, 472 lines).

Evidence page answered by Josh (2026-11-04): keep it blocked on SPB-163; close it when the fix's rerun passes.

**AC3 closed by SPB-163's rerun (2026-11-04, suite 1.11.3):** the follow-up recipe rerun on the fixed `session.ps1` (`planning/reviews/spb-163-evidence/rerun-3-final-output.txt`): ended 11 s after its result, the shot daemon's whole tree (npm, node, Chromium) stopped and named in the `left running` lines run.mjs records as `leftRunning`; kept processes (review page server, hooks) proven by SPB-163's tests; `backup.autoPush` off, not applicable. Evidence page `planning/reviews/spb-163-evidence.html`.

Evidence page approved by Josh (2026-11-04): "approved, all recommended" (close SPB-163 and SPB-134; tests are enough proof that Studio Pro is kept, the next real hands-off run will show it).
