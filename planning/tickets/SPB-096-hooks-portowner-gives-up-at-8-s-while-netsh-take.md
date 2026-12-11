---
id: SPB-096
title: "Hooks' portOwner gives up at 8 s while netsh takes about 25 s on studio-box"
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

# SPB-096 — Hooks' portOwner gives up at 8 s while netsh takes about 25 s on studio-box

## Context

From SPB-049 (2026-12-10): which-app.mjs now allows 60 s and the launchers read the listener table up to 3 times, but the hooks' portOwner still times out at 8 s, so on studio-box it reports 'unknown'. Use the same slow limit (NETSH_SLOW_MS) where a hook can afford it.

## Acceptance criteria

- [x] The hooks' listener-table read gets the slow limit (up to 60 s) where a hook can afford it, instead of 8 s
- [x] The pre-write hook still ends inside its 90 s limit: its deadline counts from the hook process's start (worst case 85 s), and git calls share it, with tests
- [x] A listener table that wasn't read says the port isn't proven, never "nothing listening"; workspace-doctor waits up to 60 s too; released

## Notes

- Evidence (criterion 1): `planning/reviews/SPB-096-evidence/netsh-timing-studio-box.json` (studio-box, 11.12.6 and 11.15 open): netsh took 9.4-11.7 s; with the old 8 s default portOwner gave pid null after about 8.2 s on ports 7782 and 7790; with the new limit it found pids 13448 and 4136 (9.4 s, 10.5 s).
- Evidence (criterion 2): `round3-preflight-tests.txt` 25/25, including "the deadline and the budget count from the process's start, time before preflight() included" (worstCaseMs <= 85000 for reads 0-75 s after start with 0-30 s spent before preflight); `round3-notes.txt` explains why reviewer E's budget probe (`round3-probe-preflight-budget.txt`) modelled the round-2 code. `round3-open-studio-pro-tests.txt` 13/13, `test.txt` 1/1.
- Evidence (criterion 3): round3-notes.txt and preflight.test.mjs's hard-deadline test (the "isn't proven" wording); CHANGELOG 2.27.0 "Model-service tokens and the pre-write check". `plugin-suite-full.txt` (round 1) had one failure, the phase-exit timing test, which passed 14/14 on re-run (`phase-exit-rerun.txt`); that flake is in SPB-122. Shipped in mendix-agentic 2.27.0 (tag `mendix-agentic--v2.27.0` = 67face0 = `release`; `git ls-remote origin refs/heads/release` gives 67face0 on 2026-12-11). Full suite on main c203baf: 776 tests, 770 pass, 0 fail, 6 skipped (`planning/reviews/release-2.27.0/full-suite-main.txt`). Every diff was reviewed by fresh no-context reviewers and their findings fixed (`planning/reviews/orchestration-2026-12-10.md`).
