---
id: SPB-232
title: Two more tests that fail only when full runs share a machine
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

# SPB-232 — Two more tests that fail only when full runs share a machine

## Context

From SPB-223 (2026-12-18), seen in one of two concurrent full runs (plus a third run waiting on the screen-demo lock), each passing alone: open-on-start '--launch while another agent holds the input lock' ('' !== 'True': the stand-in agent didn't hold the lock in time); screen-demo-live 'the cut video lines up with the subtitles' (Playwright mean 0.148 s off against a 0.05 s limit, with the lock held). The second could take a retry like SPB-198's recorder-lag test. Evidence: planning/reviews/SPB-223-evidence/pair1-run-a.txt, rerun-*.txt.

## Acceptance criteria

- [x] The stand-in agent in open-on-start's and input-lock's lock tests writes its answer beside the ready file and renames it into place, so the test never reads it half-written; it gets up to 2 minutes to start and ends with its test (10 minutes at most).
- [x] A stand-in that never starts fails with a plain message, not ENOENT.
- [x] The line-up test records again under its own name when only the mean misses, up to three recordings, and the last must meet the same 0.05 s limit with every other check.
- [x] The line-up test passes while another run holds the machine, and the full suite passes.

## Notes

**Close-out (2026-12-18)**

- Criterion 1: `plugins/mendix-agentic/test/open-on-start.test.mjs:453-459` (write beside, Move-Item into place, a 600 s loop that ends with the test process). `planning/reviews/SPB-232-evidence/round3-input-lock-open-on-start.txt` 46/46, including "--launch while another agent holds the input lock: the launcher never runs, exit 3".
- Criterion 2: commit 79326f43 ("A stand-in that never starts fails with a plain message instead of ENOENT"); covered by the same passing files.
- Criterion 3: `plugins/mendix-agentic/test/screen-demo-live.test.mjs:866` ("recording again, n of 3 (SPB-232)"). `forced-retry-scratch.txt`: a scratch copy forced 1 s off retries 2 of 3 and 3 of 3, then fails on the last, so the limit still holds.
- Criterion 4: `screen-demo-live-lineup-3.txt` and `screen-demo-live-lineup.txt`: the line-up test waited for another run's screen-demo lock (pid 6564, pid 3040) and then passed. `round2-full-suite.txt`: 1034 pass, 0 fail, 6 skipped, exit 0.
- Commits: 053d465c, 79326f43 (review round 1: stand-ins end with their test, clear messages, honest time limit). Merged to main as 6464d4d0 (with SPB-235 and SPB-233).
- Review: 3 rounds for the batch; SPB-232 was met at each. Round 1 asked for stand-in cleanup and an honest timeout; fixed in 79326f43.
- Known limits: node's per-test timeout covers the test body only, not the beforeEach that waits for the file's lock, so a run can report more than the 30-minute limit (`round2-timeout-probe.txt` shows the behaviour). The line-up test under sustained load from three or more runs was filed as SPB-236.
