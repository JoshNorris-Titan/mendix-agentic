---
id: SPB-210
title: "screen-demo-live's helpers test has a 1.5 s timeout that fails under load"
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

# SPB-210 — screen-demo-live's helpers test has a 1.5 s timeout that fails under load

## Context

From SPB-198 (2026-12-18). The 'helpers' test in screen-demo-live.test.mjs failed in the 2026-12-17 baseline with 'no visible txtName in the popup within 1.5 s'; its demo-wide timeout: 1500 is load-sensitive.

## Acceptance criteria

- [x] The helpers test waits on a condition, or its timeout is set with a stated reason, and passes during a concurrent full run
- [x] A real fault (the popup never showing) still fails it

## Notes
- 2026-12-18 evidence: the helpers test uses the library's own 8 s step limit (merged 195a3d5, final 21e6265). It passed in all four concurrent runs (planning/reviews/wave3-evidence/pair-{a,b}-{195a3d5,21e6265}.txt); in pair 2 run b it took 811 s under load and still passed (noted on SPB-223). Fault: with the popup never shown (planning/reviews/SPB-210-evidence/fault-popup-never-shows.diff) it fails, pass 0 fail 1 (fault-popup-never-shows-run.txt). Reviewed with no context, two rounds.
