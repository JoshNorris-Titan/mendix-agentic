---
id: SPB-223
title: Timing tests that fail when two full runs share a machine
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

# SPB-223 — Timing tests that fail when two full runs share a machine

## Context

From wave 3 (2026-12-18), seen in concurrent full plugin runs: uia-find 'Find-Uia's wait is the tries times one timeout plus the pauses' (both runs), unelevated-start 'Get-StartedSince counts the program started with these arguments' (both runs; passes alone), screen-demo-live 'a recorded tutorial' (one run). Also full runs from parallel sessions queue behind each other's mx-screen-demo-live.lock (held one run over 30 minutes).

## Acceptance criteria

- [ ] Each of the three tests waits on a condition or has a stated load allowance, and passes in two concurrent full runs
- [ ] The screen-demo-live lock wait is either bounded with a clear skip/fail message or documented in the tests' README
- [ ] 

## Notes
- 2026-12-18: on main 21e6265, concurrent pair 2 run a failed the unelevated-start "a task that hasn't run in time" test again (15.5 s), and in run b screen-demo-live's helpers test took 811 s but passed (planning/reviews/wave3-evidence/pair-{a,b}-21e6265.txt).
- 2026-12-18: also seen on main 9c83a25 under load (two agents' test runs going): unelevated-start 'a task that hasn't run in time is removed...' got a late start inside its 1 s window; passes alone (11/11). `planning/reviews/wave3-evidence/main-9c83a25-agentic-suite.txt`.
