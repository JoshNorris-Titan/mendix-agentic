---
id: SPB-209
title: "stale-lock's live-lock test fails when two full runs share a machine"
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

# SPB-209 — stale-lock's live-lock test fails when two full runs share a machine

## Context

From SPB-198 (2026-12-18). stale-lock.test.mjs 'a live lock is refused and kept' failed in 3 of 6 concurrent full runs: a stand-in Studio Pro from the other run matches the same 'app 5\App.mpr' name. Each test run should use names no other run can share.

## Acceptance criteria

- [x] The test's stand-in names are unique per run (e.g. include the run's pid or a random id)
- [x] It passes in two concurrent full runs, twice

## Notes
- 2026-12-18 evidence: two concurrent full-run pairs on main after the merge, planning/reviews/wave3-evidence/pair-{a,b}-{195a3d5,21e6265}.txt. Pair 1 (195a3d5): a and b each 1015/1021, 0 fail. Pair 2 (21e6265): a 1015/1022 (1 fail, the unelevated-start timing test, SPB-223), b 1016/1022, 0 fail. "a live lock is refused and kept" and the other stale-lock tests passed in all four runs. Reviewed with no context before merge (4bc1308).
- 2026-12-18: SPB-198's pair 4 also failed stale-lock 'a lock naming a process that isn't running, or a running one that isn't Studio Pro, is stale: said and removed' in both concurrent runs; same cause likely (shared stand-in names).
- 2026-12-18 (wave 3): merged 4bc1308 (63841c1). Stand-in apps are `App <pid>-<random> <n>.mpr`, and the tests' Studio Pro list is scoped to the run's own temp folder (pair 1 on names-only failed on a foreign Studio Pro pid 1280 with no command line). Alone: 6/6. No-context review: no correctness bugs; mutation probes of launch-core.ps1 (skip command-line loop, never-live pid, name match always false, no 'unknown') each fail a test; five copies run at once showed no interference (`scratchpad/review-a/m0..m4.out`). Evidence `planning/reviews/SPB-209-evidence/`.
