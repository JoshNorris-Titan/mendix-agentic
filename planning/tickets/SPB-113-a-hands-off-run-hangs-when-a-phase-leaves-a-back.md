---
id: SPB-113
title: A hands-off run hangs when a phase leaves a background process running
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

# SPB-113 — A hands-off run hangs when a phase leaves a background process running

## Context

Found on the SPB-100 proof run (SPB-079 on spb-starter, 2026-11-03). Phase B's session started the
mirror's dev server (`npx vite --port 5173`) for its screenshots and ended at 13:29 local with its
result written, but `run.mjs` didn't print "phase B: finished" or ask for the mirror approval. The
session process had exited; the vite process tree it started still held the session's stdout pipe,
and `run.mjs` waits for the stream to close, not for the process to exit. The run sat for 46 minutes
until the vite tree was killed (`taskkill /PID 28872 /T /F`, with Josh's permission), after which it
carried on at once and finished. Any background process a phase leaves running does the same, so a
hands-off run can hang with nothing on the review page and nothing in its log.

## Acceptance criteria

- [ ] `run.mjs` moves on when a phase's session process exits, even if a process it started still holds its output
- [ ] Processes a phase started and left running (such as the mirror's dev server) are stopped when the phase ends, and the run record says which
- [ ] A test starts a phase whose session leaves a child process holding stdout, and the run moves on within seconds

## Notes

Run record: `C:\Users\Josh\Mendix\spb-starter\.claude\state\autonomous\tickets\SPB-079-run.json`
(phase B end 20:15:31Z against a session result at 19:29Z); session log `kickoff\SPB-079-20261103-132542.jsonl`.

**Gate 1 (2026-11-03):** `planning/reviews/spb-113-gate-1.html`, approved; Josh picked "shut everything down and list it in
the run record". Reading moved from the ticket: the kickoff's own PowerShell pipeline over `claude` waits on the output
the same way, so both layers are fixed and the stopping is done in the kickoff layer (`session.ps1`).

**Built (mendix-agentic 1.8.1):** `scripts/exit-wait.mjs` (`runToExit`: returns on the process's exit, 2 s grace for late
output; `leftRunning` parses the lines below); `run.mjs` phases use it and record `leftRunning`; `scripts/session.ps1`
starts the session with its output going straight to the log, tracks its descendants every 2 s, and on exit stops what's
left (`left running, stopped: <pid> <name> <cmd>`), keeping Studio Pro and serve.mjs with their descendants; `kickoff.ps1
-Print` resolves `claude.exe` (PATH, else behind npm's `claude.cmd`) and runs it through `session.ps1`. Docs: autonomous
`SKILL.md`, `reference/run.md`, `CHANGELOG.md`, research notes. Not proven with a real `claude -p` phase on a project
(needs a Studio Pro run); the stand-in tests cover the mechanism.

**Evidence:**
- AC1: `test/phase-exit.test.mjs` "the runner moves on when the process exits, though a child it left still holds its
  output" passes. Stand-in with a 12 s detached child: old `spawnSync` returned after 12.1 s, `runToExit` after 2.1 s.
- AC2: "a phase whose session leaves a child holding its output moves on within seconds, and the child is stopped and
  named" passes (the child is gone, one `stopped` line with its pid); "a review page server ... is kept" passes.
- AC3: same test runs a phase as `run.mjs` does (PowerShell → `session.ps1` → stand-in) and returns in under 20 s.
- Full suite: 188/188 pass, `planning/reviews/spb-113-tests.txt`.
