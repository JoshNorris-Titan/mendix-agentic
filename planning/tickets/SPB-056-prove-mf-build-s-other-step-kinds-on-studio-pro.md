---
id: SPB-056
title: "Prove mf-build's other step kinds on Studio Pro 11.12.x"
type: task
status: in-review
priority: P3
epic: 
estimate: M
assignee: josh
labels: [authoring, suite]
depends_on: []
requested_by: 
---

# SPB-056 — Prove mf-build's other step kinds on Studio Pro 11.12.x

## Context

Found closing SPB-055 (2026-11-19). mf-build.mjs was built and proven on 11.15 (Ameristar). SPB-055 found its create refused on 11.12.2 and 11.12.6 (string returnType) and fixed that, but only a queued call step was then proven on 11.12.x. Retrieve (with range and sort), create, change, commit, delete, count, log with arguments, var/set, a split and a return value are unproven there; any of them may need a different shape on 11.12.x, and 11.12.2 reports a refusal without the error flag. Until proven, a 11.12.x session using mf-build for those steps should check the reply text and mx check after a save.

## Acceptance criteria

- [ ] A proof script sends an mf-build spec using every step kind (and a non-Void return) on tt-proof (11.12.2) and throwaway (11.12.6), saving with `save-app.ps1` where writes don't save themselves, and `mx check` has 0 errors; evidence saved
  - throwaway (11.12.6): **met** (below). tt-proof (11.12.2): **not met**, tt-proof isn't on studio-box; a laptop follow-up.
- [x] Any shape that fails is fixed in mf-build per version, with a test, and the proof re-run on 11.15.0 too
- [x] `scripts.md`'s mf-build section and `tested-limits.md` say which step kinds are proven on which versions

## Notes

2026-12-11 (autonomous session on studio-box; Gate 1 and final approval skipped by Josh's pre-approval, recommended
options taken). Decisions: the 11.12.2 half is left for the laptop (tt-proof lives there); the throwaway has no
`UnitTesting` module, so the proof makes a stand-in one (ReportStep, AssertUsingExpression, built by mf-build too)
and removes it; proof model changes are thrown away (the checkouts restored with git after Studio Pro closed).

**Proof script.** New `planning/tools/prove-mf-build-steps.mjs <app> [--module M] [--keep]`: test entities
`ZZ056_Item`/`ZZ056_Tag` and an association (over the connection), queue `ZZ056_Q` (model service), then flows built
by `mf-build.mjs` and sent create + updates in order: `ZZ056_Void` (Nothing), `ZZ056_Helper` (Integer parameter and
return), `ZZ056_All` (every step kind: var, create, change with refresh, commit with and without events, retrieve
with XPath + range + two sorts, first, by association, count, log with level and two arguments, call with `out`,
set, queued call with a fixed retry, report, assert, a split ending in an end with a value, a split that merges,
delete; Integer and Object parameters; Boolean return). Saves with `save-app.ps1` when
`writesSaveThemselves(version) !== true` (both versions here save themselves). Then `mx check`, then
`mf-build --compare` on every flow, then SPB-099's live check.

**What failed and was fixed (all on 11.12.6; tests in `plugins/mendix-agentic/test/mf-build.test.mjs`):**
1. Positions: the 11.12.6 constructor takes `relativeMiddlePoint {x, y}` and ignores `x`/`y`. The first run's flows
   were correct (0 errors) but every object sat at 0,0, which `--compare` caught. mf-build now sends
   `relativeMiddlePoint` on 11.12.x. Test: "11.12.x: positions go in relativeMiddlePoint".
2. `ped_read_document` refuses `depth` on 11.12.6 (the read gives one level below its path). `lib/mcp.mjs`
   `readDocument` now falls back to reading path by path (`readDocumentFull`), and `--compare` uses it. Test:
   "readDocument on 11.12.x".
3. `--compare` read shapes: 11.12.6 reads a variable type as `{$Type: "DataTypes$IntegerType"}` and a
   by-association retrieve as `retrieveSource: AssociationRetrieveSource`; 11.15's deep read leaves out an Integer
   `variableType` and a create's `commit: "No"` (stored: they read back by path), so `--compare` now reads by path
   what a deep read left out. Tests: the two `--compare` tests.
None of the sends themselves failed on either version once these were in: every create and update was accepted.

**Evidence** (`planning/reviews/SPB-056-evidence/`):
- `mf-build-steps-throwaway.json` (11.12.6, final run 2026-12-11 16:46Z): baseline 0 errors; 16 steps ok,
  `mx check` "The app contains: 0 errors." after every flow; `--compare` "matches the spec" for all five flows
  (`ZZ056_All`: 27 objects, 25 flows, 29 operations in 3 calls). ALL PASS.
- `mf-build-steps-ameristar-1115-proof.json` (11.15.0, module `Main`, real `UnitTesting`, 2026-12-11 16:44Z):
  baseline 0 errors, 0 errors after, all three flows match. ALL PASS.
- `*-<app>.payloads.json`: the spec, outline and ops sent for each flow.
- Earlier runs on the same day found the three problems above (an earlier 11.12.6 run's evidence was overwritten by
  the final run; its baseline once read 7 errors because a `--keep` run's flows still called the stand-in module
  removed by hand; the final run started from 0).
- Tests: `node --test plugins/mendix-agentic/test/mf-build.test.mjs` 12 pass, 0 fail (6 fail on `HEAD`'s
  `mf-build.mjs`); `mf-lisp.test.mjs` 7 pass, 0 fail.

**Housekeeping.** One Studio Pro at a time: throwaway (11.12.6, 7796) twice and the 11.15 copy (7790) once, each
closed with `close-app.ps1` (lock gone). 11.12.6's MCP port set back to 7782 after each throwaway run, 11.15.0's
stayed 7790. Both checkouts restored with `git restore` (and the stand-in's `themesource/unittesting` removed);
`git status` shows only the throwaway's own untracked `.claude/` and `.mcp.json`, as before.

**Follow-ups:** the 11.12.2 half on tt-proof (laptop); other scripts that send `depth` straight to
`ped_read_document` (`app-run.mjs`, `find-affected-tests.mjs`'s documents path, `probe-*.mjs`) are still refused on
11.12.6.
