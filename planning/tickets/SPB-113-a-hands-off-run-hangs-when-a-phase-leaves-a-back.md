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
