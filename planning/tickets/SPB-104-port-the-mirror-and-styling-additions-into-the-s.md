---
id: SPB-104
title: Port the mirror and styling additions into the suite
type: story
status: done
priority: P1
epic: SPB-097
estimate: L
assignee: josh
labels: []
depends_on: [SPB-100, SPB-110]
requested_by: 
---

# SPB-104 — Port the mirror and styling additions into the suite

## Context

Josh chose to port these mirror and styling practices into the suite. Approved on `reviews/spb-098-sort.html` (SPB-098, 2026-11-03); the ids are that page's. Where each practice lives today is in SPB-098's Notes and the project files named there.
They belong with the mirror's machinery, which SPB-100 makes come from one versioned place.

## Acceptance criteria

- [x] m1 Committed screenshot baselines for every mirror page, and a style change compared only on the pages it reaches
- [x] ~~m2~~ moved to SPB-164 (the mirror's three sizes of check), split at Gate 1
- [x] m3 The full styling fast lane, starting with which screens a style rule reaches
- [x] ~~m4~~ moved to SPB-151 (the mirror's port write gets the suite's restore point and error gate)
- [x] m5 Each build hand-off carries a port report: how it ran, warnings, changes that can't be reverted exactly, departures from the approved mirror
- [x] ~~m6~~ moved to SPB-128 (screen demos can record the mirror)
- [x] Each is shown working on a proof copy with a mirror, with the evidence in Notes

## Notes


SPB-110 close-out (2026-11-03): now startable (the mirror engine is the suite's, `plugins/mendix-agentic/mirror/`), but kept in backlog: these practices come from Titan Time's and WebCoQuote's mirrors, the same files SPB-126 sorts. Ready once SPB-126's sort page is approved, so each port lands on the merged engine.

SPB-112 close-out (2026-11-03): m6 (mirror demo videos at the mirror hand-off) overlaps SPB-128, which gives screen-demo a mirror target. Do m6 there, or after it.

Groomed (2026-11-04, after SPB-163): SPB-126's sort is done, so its ready condition is met. m4 is SPB-151's whole ticket and m6 is now a criterion of SPB-128, so both are struck here. Still an L: its Gate 1 may split m1 to m3 and m5.

**Gate 1 (2026-11-04):** `reviews/spb-104-gate-1.html`. The suite engine already has the reference-picture comparison (`src/app/reference.ts`, `runDiff` with `--reference`, `--reached-by`, `VERDICT-THEME`) plus `blast` and `shot`, but no `diff` script, no `verify.mjs` (check / gate / nightly paths) and none of the test tiers those paths run (the projects carry S0-S9, P0-P7). Proposed: split m2 into its own ticket. Questions: the split, how nightly starts, which proof copies. Waiting for approval.

**Gate 1 approved 2026-11-04**, all recommendations: m2 split into SPB-164 (done next); the nightly run starts as a scheduled job on this machine, off until a project turns it on (recorded on SPB-164); proofs reuse the SPB-126 copies in `C:\Users\Josh\Mendix\spb-126-proof\`.

**Built (suite 1.12.0, starter 1.3.2, 2026-11-04).** Engine: `scripts/diff.mjs` (entry for the existing `runDiff`), `scripts/port-report.mjs`, npm scripts `diff`, `diff:reference`, `port:report`. Skills: `gate-3-mirror` (reference set checked current before a change and rewritten when behind, missing or after approval; `diff --reference` before the hand-off; Titan Time's fast lane with `--reached-by`, one look, the stop on an unnamed moved screen; all-or-nothing set carries on without the comparison), `gate-4-build` (port report per ported page). Mirror `CLAUDE.md`, `docs/port-procedure.md`, `EXTRACTION.md`, README, CHANGELOG; `docs/starter-decisions.md` L9 marked superseded in part; starter `manual-text.md`. Tests: new `test/mirror-checks.test.mjs`.

Decided mid-flight (two-way door): the set stays all or nothing (Titan Time's rule); a mirror with a page that can't shoot cleanly gets no set and Gate 3 carries on without the comparison. Filed SPB-165 (a set that leaves such pages out) and SPB-166 (two Titan Time pages differ between sessions).

**Evidence (2026-11-04)**, outputs in `reviews/spb-104-evidence/`:
- Suite tests 215/215 (`suite-tests.txt`).
- Upgrade on all four copies (`upgrade.txt`): Titan Time and WebCoQuote list their own `scripts/diff.mjs` and take the suite's with `--take-suite`; Ameristar and Brookfield get `diff`, `diff:reference`, `port:report`; all four `engine OK: suite 1.12.0`.
- m1: Titan Time copy, `diff -- --update-reference` wrote all 65 pages, each shot twice byte-identical (`titan-time-1-reshoot-set.txt`). With an unrelated caption edit on `Core.Account_Overview` plus the SCSS edit below, `diff -- --reference` over all 65 named Account_Overview as moved (1,447 px), a page `blast` never named (`titan-time-4-full-with-stray-edit.txt`). After undoing both, 63 SAME and 2 DIFFERS by 20 and 52 px, the same alone (`titan-time-5`, `titan-time-6`): session-to-session drift, SPB-166. Ameristar: the set refuses on `Main.AIExtraction_Review_Dashboard` (role RoleA not in the app, an unresolved list source), nothing written (`ameristar-1-start-set.txt`), SPB-165.
- m3: Titan Time copy, `.tt-divider-b` border changed: `blast` before named 3 pages (`titan-time-2`, run on the selector), `blast <file>` after the same 3, `css:verify` CHANGED as expected, `diff --reference --reached-by` shot 3 of 65 and `VERDICT-THEME moved=3 pixels=415488` (`titan-time-3-lane.txt`).
- m5: `port:report` on real past runs (`port-report-titan-time.txt`, `port-report-webcoquote.txt`, `port-report-review-cases.txt`): verified op-by-op, a refusal with its pre-flight problems, a reverted port, a no-op, unsorted design-property maps marked not exactly revertible (matching WebCoQuote's real inexact revert), a root replace's whole-page undo record. Sweep: 308 runs, 0 failures (`port-report-sweep.txt`).

Cold review 1 (fresh agent, `git diff c6df2f7 -- plugins/ docs/`, level high): 11 findings, all taken. Fixed: the report said a page could be put back exactly when unsorted maps make that impossible (high); W2 lines on refused plans and missing after an applied root replace; Gate 3 had no step for a set missing a page or behind after a port (now: check current first, rewrite when behind); `--reached-by` instead of the full comparison when a change also edits a page (now full at Gate 3, `--reached-by` only in the lane); "applied" for a run that may have thrown before writing; the whole-page undo line under "can't be reverted" after an exact revert; op-by-op reasons shown as refusals; one bad `plan.json` crashed the report (folder name gives the page and time, exit 2 on an unreadable run); `EXTRACTION.md` stale; two test weaknesses.

Cold review 2 (fresh agent, `git diff 977b7c3 -- plugins/ docs/` plus uncommitted, level high): 8 findings, all taken, shipped as **1.12.1** (1.12.0's released changelog entry restored, not edited). Fixed: the revert verdict counted unsorted maps in the edited page (`plan.sorted`) instead of the before-value the revert writes (`plan.ledger.before`); measured on real runs it gave false alarms (MonthlyExportPDF 22 vs 0) and could miss one; Gate 3's first check stops on the first missing reference (re-run on the pages that have one); only THEME CHANGED pages with moved pixels are named; identity proof writes reported as applied; a throw that may precede the write says "may have"; run times on one format; test temp folder cleaned up.

Cold review 3 (fresh agent, the fixes, level medium): compared the verdict with every real revert (16 exact, before-values 0 unsorted; the one inexact, before-value unsorted): correct. 6 findings, all taken, shipped as **1.12.2**: op-by-op runs point to their own revert ops before git; with several runs a damaged one is named and the rest printed; a no-op that threw counts as nothing written; Gate 3's first check handles a baseline folder for a removed page and a run with no verdict for another reason; the fast lane names which step it means; README matches.

Final (suite 1.12.2): tests 215/215 (`suite-tests.txt`); all four copies `engine OK: suite 1.12.2` (`upgrade-1.12.2.txt`); port report sweep 308 runs, 0 failures; reviewer cases re-run (`port-report-review-cases.txt`). Evidence page: `reviews/spb-104-evidence.html`, waiting for Josh's approval. Open question on it: Ameristar's RoleA sample data goes on its move (SPB-102) or its own ticket.

**Approved and closed 2026-11-04** (Josh, evidence page: "Approved, go with the recommendations"). The Ameristar RoleA fix was to go on its move, but SPB-102 and SPB-140 are done, so it is SPB-167.
