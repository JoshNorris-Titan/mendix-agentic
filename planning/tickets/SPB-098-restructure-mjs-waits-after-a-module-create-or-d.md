---
id: SPB-098
title: restructure.mjs waits after a module create or delete and removes the leftover themesource folder
type: story
status: done
priority: P3
epic: 
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-098 — restructure.mjs waits after a module create or delete and removes the leftover themesource folder

## Context

From SPB-042 (2026-12-10): two module calls of the same kind back to back stalled Studio Pro 11.12.6 in 2 of 8 rounds; scripts.md advises ~15 s between them. A model-service module delete also leaves themesource/<module> on disk. Build both into restructure.mjs.

## Acceptance criteria

- [x] After a module create or delete (failed or timed out too), restructure.mjs's next write waits until 15 s have passed, and apply and undo return only once they have, also when they fail
- [x] A module delete's leftover `themesource/<module>` is held (recorded before anything is removed) and put back by undo, never lost
- [x] Proven on the 11.12.6 throwaway, with tests; released

## Notes

- Evidence (criteria 1-3): `planning/reviews/SPB-098-evidence/module-pace-throwaway-1796926483579.json` (throwaway, 11.12.6, 2026-12-10): apply outcome clean; "apply returned 15 s or more after the module delete answered" (applyReturnedAfterMs 15001); module gone; themesource/zz098_m gone from the checkout and held with its own file; undo: the call after the module create started 15 s or more later; module and microflow back; themesource/zz098_m holds its own file again. All pass.
- Evidence (error paths): `round2-probe-restructure2.txt`: apply stopping partway on a read-back timeout still keeps the gap ("gap not waited (ms): 0"); `round2-tests.txt` 55/55, `touched-tests.txt`. The orchestrator re-ran reviewer G's probes P1-P5 on round 2 (checkout whole and clean, gap 0, set aside, distinct hold paths, holdDir saved). Merged 6f5b167. CHANGELOG 2.27.0 "restructure.mjs paces module calls and keeps the leftover theme folder". Shipped in mendix-agentic 2.27.0 (tag `mendix-agentic--v2.27.0` = 67face0 = `release`; `git ls-remote origin refs/heads/release` gives 67face0 on 2026-12-11). Full suite on main c203baf: 776 tests, 770 pass, 0 fail, 6 skipped (`planning/reviews/release-2.27.0/full-suite-main.txt`). Every diff was reviewed by fresh no-context reviewers and their findings fixed (`planning/reviews/orchestration-2026-12-10.md`).
- Follow-ups (paced() in repro-module-hang.mjs and prove-restructure.mjs, themesource/zz* cleanup, themesourceDir('..'), held folders under .claude/state): SPB-128. prove-module-pace.mjs's old token path: SPB-130.
