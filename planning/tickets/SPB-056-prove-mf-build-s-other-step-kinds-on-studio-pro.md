---
id: SPB-056
title: "Prove mf-build's other step kinds on Studio Pro 11.12.x"
type: task
status: done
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

- [x] A proof script sends an mf-build spec using every step kind (and a non-Void return) on throwaway (11.12.6), saving with `save-app.ps1` where writes don't save themselves, and `mx check` has 0 errors; evidence saved
  - The tt-proof (11.12.2) half is split out to SPB-134 (laptop): tt-proof isn't on studio-box.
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

**Round 2 (2026-12-11, no-context review of 67face0..202ce43; fakes only, no Studio Pro).** No blocker. Fixed:
1. `relativeMiddlePoint` is sent on **11.12.6 only** (the version proven); 11.12.2 keeps `x`/`y` until tt-proof runs,
   since it refuses unknown keys and answers a refused create success-shaped. Docs that said "11.12.x" now say 11.12.6,
   and say nothing in mf-build's current payloads is proven on 11.12.2 (`scripts.md`, `microflows.md`,
   `tested-limits.md`, the `mf-build.mjs` header, `research-notes.md`).
2. `prove-mf-build-steps.mjs`: clean-up in a `finally` (paced 20 s either side of the module delete), each step caught
   and recorded; the stand-in UnitTesting module is marked (`%LOCALAPPDATA%\mendix-agentic\zz056-standin-<app>.json`,
   its module id) so a rerun recognises and removes one left behind; its `themesource` folder (restructure.mjs
   `themesourceDir`) and any `javasource`/`javascriptsource` folder are removed; the evidence file is written on failure
   too; an apps.json entry naming a `workspace` (a real checkout, e.g. brookfield) is refused unless
   `--allow-real-checkout`. Only the refusal was run (no Studio Pro this round); the `finally` path is unrun live.
3. `lib/mcp.mjs` path-by-path read: level by level, up to 25 paths per call, budget 200 calls / 120 s, past it a named
   `ReadBudgetError`; the depth refusal is remembered per connection. The reviewer's 40-entity domain model at depth 5
   went from 1043 calls to 45. `ds-smoke.mjs` now stops with exit 2 "READ FAILED" when a domain model read fails (a
   module with no domain model still gives UNKNOWN). Multi-path reads were seen live with 4 paths only.
6. `--compare` reads a position the read left out by path, and calls one it still can't read a difference.

Evidence: `planning/reviews/SPB-056-evidence/round2-tests.txt` (`mf-build.test.mjs` 15 pass, 0 fail, new: budget and
batching, cached refusal, 11.12.2 keeps x/y, missing position, ds-smoke read failure (fails on the old ds-smoke);
`mf-lisp.test.mjs` 7 pass) and `round2-probes.txt` (the reviewer's probes re-run: 45 calls, shapes equal; the
brookfield refusal).

**Round 2 live (2026-12-11, 11.12.6 throwaway on studio-box).** The round-2 code ran end to end: ALL PASS, `--compare`
matched on all five flows, each read path by path in 4 to 14 `ped_read_document` calls (mf-build now prints a `READ`
line with the count). A forced error partway (`ZZ056_FAIL=throw`, a prove-script-only switch) was cleaned up by the
finally, with mx 0 errors after. A forced exit with no clean-up (`ZZ056_FAIL=crash`) left the stand-in and its marker,
and the next run found it through the marker, reused it and removed it, with mx 0 errors. Found live: 11.12.6 can't read
`Security$ProjectSecurity` at all ("Unknown document type"), so `ds-smoke.mjs` crashed there. It now stops with
`NOT SUPPORTED` (exit 2, with a test), and `scripts.md` says so. `access-rules.mjs` plan and check ran read-only and
clean. Evidence: `planning/reviews/SPB-056-evidence/round2-live-reads.txt`, `round2-live-steps-*.json` and
`round2-live-tests.txt` (15 pass, 0 fail). The throwaway was restored by git, and its port is back to 7782.

**Round 3 (2026-12-11, fakes only).** Review fixes:
- Path reads match answers by path, so an answer the reply drops is an error, never another path's value.
- The read budget is time (120 s), with 2000 calls only as a backstop.
- ds-smoke treats only the read's own `Could not find '<module>'` as "no domain model". It stops with exit 2 on a flow it can't read, and its NOT SUPPORTED message names the version.
- `--compare` stops with exit 2 (`NOT READABLE`) when its by-path re-reads fail.
- mf-build prints a stderr NOTE that positions go as x/y on 11.12.x other than 11.12.6, and a build-numbered 11.12.6 counts as 11.12.6.
- The prove script removes only the stand-in folders it saw appear (kept in the marker), and only once the marker's module is deleted. If that module can't be found, it reports a failure and keeps the marker.
- tested-limits.md records the live 25-path batches.

Evidence: `planning/reviews/SPB-056-evidence/round3-tests-and-probes.txt` (`mf-build.test.mjs` 18 pass, 0 fail; the reviewer's three probes re-run). The prove-script change is not live-proven (no Studio Pro this round).

**Close-out (2026-12-11).** Release: shipped in mendix-agentic 2.28.0 and mendix-starter 2.3.0 (tags `mendix-agentic--v2.28.0`, `mendix-starter--v2.3.0`, commit 086160c; `git ls-remote origin refs/heads/release` = 086160c3; CHANGELOG entries in `plugins/mendix-agentic/CHANGELOG.md` 2.28.0 and `plugins/mendix-starter/CHANGELOG.md` 2.3.0). Full suite on main: `planning/reviews/release-2.28.0/full-suite-main.txt` 867 tests, 861 pass, 0 fail, 6 skipped. Session log: `planning/reviews/orchestration-2026-12-10.md`. Each diff reviewed by fresh no-context reviewers over several rounds (rounds above).
- Criterion 1 (throwaway 11.12.6): `planning/reviews/SPB-056-evidence/mf-build-steps-throwaway.json` (11.12.6, 2026-12-11 16:46Z): every step `"ok": true` (17), `mx check` 0 errors after every flow, `--compare` matches all five flows; re-run on the round-2 code in `round2-live-steps-live.json` / `round2-live-reads.txt` (ALL PASS, forced failure and crash cleaned up). Saving: both versions' writes save themselves, so `save-app.ps1` wasn't needed. The tt-proof (11.12.2) half wasn't run (not on studio-box) and is split to **SPB-134** (label laptop); the criterion's text now names the throwaway only.
- Criterion 2: the three 11.12.6 failures (positions, `depth` refusal, `--compare` read shapes) fixed in mf-build / `lib/mcp.mjs` with tests: `round3-tests-and-probes.txt` `mf-build.test.mjs` 18 pass, 0 fail; re-run on 11.15.0: `mf-build-steps-ameristar-1115-proof.json` every step `"ok": true` (12), 0 errors, all three flows match.
- Criterion 3: `plugins/mendix-agentic/skills/studio-pro-authoring/reference/scripts.md` (mf-build section, "Proven, step kind by step kind", lines ~95-128) and `tested-limits.md` ("mf-build's step kinds on 11.12.6 and 11.15.0 (SPB-056, SPB-099, 2026-12-11)", which says 11.12.2 is not proven here).
- Follow-ups filed: SPB-134 (11.12.2 on tt-proof, laptop), SPB-135 (scripts that still send `depth` straight to `ped_read_document`), SPB-136 (ds-smoke on 11.12.6, no `Security$ProjectSecurity`), SPB-138 (round-3 fixes live on 11.12.6).
