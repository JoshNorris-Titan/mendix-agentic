---
id: SPB-090
title: Old spb-box token path in probe-json-structures and the planning prove scripts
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

# SPB-090 — Old spb-box token path in probe-json-structures and the planning prove scripts

## Context

From SPB-044 (2026-12-10): open-app.ps1 now writes the model-service token to %LOCALAPPDATA%\mendix-agentic\<app>.model-token (model.mjs tokenFileFor), but the suite's probe-json-structures.mjs:58 and planning prove-*/copy-client scripts still read %LOCALAPPDATA%\spb-box\. Point them at tokenFileFor.

## Acceptance criteria

- [x] \`probe-json-structures.mjs\` reads the token through the suite's one reader in %LOCALAPPDATA%\mendix-agentic\ (its \`--app\` is the token name), not spb-box
- [x] The planning prove and copy-client scripts of the time read it through `apps.mjs` planToken
- [x] An unsafe token name, an unset LOCALAPPDATA or a bad port in the file is refused, with tests
- [x] A test pins that no script hard-codes the old path; released with a CHANGELOG note

## Notes

- Evidence (criteria 1, 2): `planning/reviews/SPB-090-evidence/tests.txt` 5/5, `round3-json-structures-tests.txt` 16/16, `round3-apps-tests.txt` 6/6, `round3-open-app-tests.txt` 19/19, `round3-screen-demo-tests.txt` 11/11, `round3-side-by-side-tests.txt` 22/22.
- Evidence (criterion 3): `round3-model-token-tests.txt` 7/7; `round3-probe-model-token.txt`: "café", tab, newline, "...", "a..b" and a trailing space are refused; LOCALAPPDATA unset, "C:foo" or blank is refused; a body that isn't "<port> <token>" is refused. Reserved Windows names (CON, NUL...) still pass: SPB-122.
- Evidence (criterion 4): planning/tools/apps.test.mjs "SPB-090: no script hard-codes the old %LOCALAPPDATA%\spb-box token path"; reviewer E's full-range review, round 3 (f6de373..75d3949) merged with tests on main 110/110 (orchestration log). CHANGELOG 2.27.0 "Model-service tokens and the pre-write check" and the autonomous.app name rule under "What a project must do". Shipped in mendix-agentic 2.27.0 (tag `mendix-agentic--v2.27.0` = 67face0 = `release`; `git ls-remote origin refs/heads/release` gives 67face0 on 2026-12-11). Full suite on main c203baf: 776 tests, 770 pass, 0 fail, 6 skipped (`planning/reviews/release-2.27.0/full-suite-main.txt`). Every diff was reviewed by fresh no-context reviewers and their findings fixed (`planning/reviews/orchestration-2026-12-10.md`).
- Found at close (2026-12-11): planning/tools/prove-module-pace.mjs:30, added later by SPB-098 (3d2147a), still reads %LOCALAPPDATA%\spb-box; the guard test's own line rule flags it, so that test should fail on main now. Split to SPB-130 (P2, ready).
- Old spb-box token files on both machines, and the reserved-names gap: SPB-122. SPB-091 (Brookfield dry run, laptop) depended on this and is now unblocked; it stays backlog until the laptop is reachable.
