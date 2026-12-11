---
id: SPB-106
title: "Park a hands-off run when unit tests can't run, unless the change has no logic"
type: task
status: done
priority: P3
epic: 
estimate: S
assignee: josh
labels: [suite, autonomous]
depends_on: []
requested_by: 
---

# SPB-106 — Park a hands-off run when unit tests can't run, unless the change has no logic

## Context

From SPB-081 (2026-12-10): a hands-off run on the Ameristar 11.17 proof copy passed Gate 5 with UNIT TESTS NOT RUN (no unit-test password). Josh decided: park the run when unit tests can't run, unless the change has no logic (pages, text only), where Gate 5 may pass with a note.

## Acceptance criteria

- [x] Gate 5 parks a hands-off run when unit tests can't run (no password, or the test run fails to start) and the change touches logic (microflows, nanoflows, Java actions, rules)
- [x] A change with no logic still passes Gate 5, with "unit tests not run" and the reason in its record
- [x] Tests cover both cases; shipped in a suite release with a CHANGELOG note

## Notes

- Evidence (criterion 1): `planning/reviews/SPB-106-evidence/round3-probe-verdict.txt`: a crashed run, a failed run, exit 3 with no count, a stale or unreadable record, and no Gate 4 result each give ok:false "no clean unit-test run since Gate 4 (...) and the change has logic (rules/logic-or-wording.md); park". `round3-probe-runner.txt` and `round3-probe-cli.txt` (START FAILED / STOPPED ANSWERING, exit 2). The orchestrator re-ran reviewer B's probes on 76d4314: all fixed.
- Evidence (criterion 2): `unit-gate-tests.txt` 8/8, including "a change with no logic passes with the reason noted; --no-logic is refused unless the plan's tier is cosmetic" and "gate-result.mjs 5 green --no-logic: a cosmetic change gets past the unit-test rule with the reason noted". gate-5-prove/SKILL.md:243 `UNIT TESTS ... NOT RUN: <why>; <the change has logic | no logic: why>`.
- Evidence (criterion 3): `main-after-merge-full-suite.txt` 703 tests, 697 pass, 0 fail, 6 skipped after merge 8943a6e; CHANGELOG 2.27.0 "Hands-off runs: unit tests before green" and the "What a project must do" line on "tests": { "unit": false }. Shipped in mendix-agentic 2.27.0 (tag `mendix-agentic--v2.27.0` = 67face0 = `release`; `git ls-remote origin refs/heads/release` gives 67face0 on 2026-12-11). Full suite on main c203baf: 776 tests, 770 pass, 0 fail, 6 skipped (`planning/reviews/release-2.27.0/full-suite-main.txt`). Every diff was reviewed by fresh no-context reviewers and their findings fixed (`planning/reviews/orchestration-2026-12-10.md`).
- Follow-ups: SPB-112 (a tier line like 'cosmetic / logic' read as cosmetic), SPB-113 (MENDIX_MX override; run.md note on the extra app start).
