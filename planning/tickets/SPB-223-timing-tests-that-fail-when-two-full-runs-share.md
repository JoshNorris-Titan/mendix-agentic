---
id: SPB-223
title: Timing tests that fail when two full runs share a machine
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

# SPB-223 — Timing tests that fail when two full runs share a machine

## Context

From wave 3 (2026-12-18), seen in concurrent full plugin runs: uia-find 'Find-Uia's wait is the tries times one timeout plus the pauses' (both runs), unelevated-start 'Get-StartedSince counts the program started with these arguments' (both runs; passes alone), screen-demo-live 'a recorded tutorial' (one run). Also full runs from parallel sessions queue behind each other's mx-screen-demo-live.lock (held one run over 30 minutes).

## Acceptance criteria

- [x] Each of the three tests waits on a condition or has a stated load allowance, and passes in two concurrent full runs
- [x] The screen-demo-live lock wait is either bounded with a clear skip/fail message or documented in the tests' README
## Notes

2026-12-18, wave 4, shipped in mendix-agentic 2.38.0. Evidence: planning/reviews/SPB-223-evidence/ (pair1-run-a/b.txt, alone-*.txt, break-*.txt, fix2-*.txt).
- uia-find: load allowance stated in the test (2.4 s / 2.7 s), still fails on an extra pause (break-uia-double-pause.txt). unelevated-start: the never-ran case runs a uniquely named copy of cmd.exe, so another run's processes (readable or not) can't count (fix2-break-no-late-detection.txt, fix2-crosstalk-cmd-exit-0.txt); Get-StartedSince's exit code no longer comes from taskkill. Tutorial: one retry only when every failed check is an uncaptioned stretch, from a clean folder (fix2-forced-retry-scratch.txt).
- Two concurrent full runs (13:21-14:12): all four target tests passed in both; other failures there filed as SPB-232.
- Lock: documented in plugins/mendix-agentic/README.md (unbounded on purpose, 30 minutes or more, stderr line every 30 s, stale rules); the lock is rewritten every 60 s while a test holds it.
- Commits d4c82f2, 35a06eb; no-context review, findings fixed.

- 2026-12-18: on main 21e6265, concurrent pair 2 run a failed the unelevated-start "a task that hasn't run in time" test again (15.5 s), and in run b screen-demo-live's helpers test took 811 s but passed (planning/reviews/wave3-evidence/pair-{a,b}-21e6265.txt).
- 2026-12-18: also seen on main 9c83a25 under load (two agents' test runs going): unelevated-start 'a task that hasn't run in time is removed...' got a late start inside its 1 s window; passes alone (11/11). `planning/reviews/wave3-evidence/main-9c83a25-agentic-suite.txt`.
