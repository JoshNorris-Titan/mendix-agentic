---
id: SPB-177
title: "Take suite 1.17.0 on the four projects' mirrors (the three sizes of check)"
type: task
status: done
priority: P1
epic: SPB-097
estimate: M
assignee: josh
labels: []
depends_on: [SPB-164]
requested_by: 
---

# SPB-177 — Take suite 1.17.0 on the four projects' mirrors (the three sizes of check)

## Context

SPB-164 shipped the mirror's three sizes of check and moved 73 project tests into the suite (1.17.0). Each real project's mirror needs the CHANGELOG 1.17.0 upgrade steps, as done on the spb-126-proof copies: engine upgrade taking scripts/verify.mjs and each superseded test by name, delete the support files only those used (WebCoQuote also its own S6/roundtrip, S7/donor, S7/patch-safety, S7/added-keys), cut the runner half out of test/S0/config-and-verify, move the orphan-classes allow list, write test/sizes.json at the old sizes, regenerate widget definitions, then npm run check. Each project decides its unstyled classes (SPB-173). Titan Time and WebCoQuote first (they carry the old runner); Brookfield and Ameristar only gain the scripts and test/sizes.json. Proof: each mirror's npm run check and npm run gate output, their own already-failing tests named (SPB-141, SPB-152, SPB-160).

## Acceptance criteria

- [x] Titan Time's and WebCoQuote's mirrors are on 1.17.0: the old runner and the moved tests replaced, their own tests listed by size in `test/sizes.json`
- [x] Brookfield's and Ameristar's mirrors are on 1.17.0 with `test/sizes.json` listing their own tests
- [x] Each project's unstyled classes decided with Josh (SPB-173) and its widget definitions regenerated
- [x] Each mirror's `npm run check` and `npm run gate` run, the output in Notes, with any of the project's own already-failing tests named against SPB-141, SPB-152 or SPB-160

## Notes

**Gate 1 (2026-11-05):** `reviews/spb-177-gate-1.html`. Real mirrors: Titan Time `ui/` (engine 1.9.0, remote), WebCoQuote `ui/` (1.10.0, local only), Brookfield `mirror/` (1.10.0, local only), Ameristar `mirror/` (1.10.0, remote); all clean on `main`. Titan Time and WebCoQuote also take `scripts/diff.mjs` (the 1.12.0 step) alongside the 1.17.0 steps. Proposed: unstyled classes allow-listed pointing at SPB-173; commit locally, push after evidence approval; nightly off. Waiting for approval.

**Gate 1 approved 2026-11-05**, all recommendations: unstyled classes allow-listed pointing at SPB-173; commits local on each mirror's `main`, pushed only after the evidence is approved; nightly off on all four.

**Titan Time `ui/` (2026-11-05).** `engine.mjs upgrade --take-suite scripts/verify.mjs,scripts/diff.mjs,<the 70 superseded>` (1.9.0 -> 1.17.0; the 70 unchanged since the proof copy's source, checked by git), `npm install`; support files deleted; runner half cut from `test/S0/config-and-verify.test.ts` (the proof's cut file, identical apart from the cut); allow list moved, `tt-first-task-none` reason pointing at SPB-173; `test/sizes.json` the proof's (the one new own test, `test/P1/unexport-correction.test.ts`, is under `test/P1/` nightly); old `test:check/gate/nightly/nightly-browser` scripts removed; widget definitions regenerated (S8 definitions 4/4). Quick check (`spb-177-evidence/tt-check.txt`): sizes, typecheck, css:verify PASS; `tests:quick` the same 40 own failures as the proof (SPB-141) plus `test/suite/P0/reference` "one theme for the whole set" (4 stylesheet sets among 65 pages; the old copy at HEAD fails the same, so it was there before); `flows:check` FAIL: the app's model changed (checkout commits 2026-11-04 17:31, 19:45 UTC) after the mirror's flows were last generated (97f875b, 17:04 UTC) — a sync the project owes, not the upgrade.

**WebCoQuote `ui/`, Brookfield `mirror/`, Ameristar `mirror/` (2026-11-05).** WebCoQuote: same steps as Titan Time plus its own S6/roundtrip, S7/donor, S7/patch-safety, S7/added-keys and S8/widget-xml, S7/helpers, S9/mdp; 67 superseded taken; 13 classes allow-listed pointing at SPB-173. Brookfield and Ameristar: `engine.mjs upgrade` (nothing superseded), `npm install`, `test/sizes.json` (Brookfield empty; Ameristar `test/poc/poc.test.ts` nightly), Ameristar's 2 classes allow-listed; `test/app-projects.ts` in all four has no group besides the suite's browser ones. Widget definitions regenerated in all four (S8 definitions 4/4 each). `engine:check` OK in all four after commit.

**Commits, local only (push after evidence approval):** Titan Time 835923b, WebCoQuote 1050513, Brookfield ba3ab46, Ameristar 91a15f8.

**Quick check (`spb-177-evidence/*-check.txt`):**
- Titan Time: CHECK FAIL — sizes, typecheck, css:verify PASS; tests:quick 41 failed (SPB-141's 40, identical to the proof; plus the reference-set theme test, SPB-178); flows:check FAIL (SPB-178).
- WebCoQuote: CHECK FAIL — sizes, typecheck, css:verify, flows:check PASS; tests:quick 35 failed (SPB-152's 27, identical to the proof; plus 8 reference-set tests that the old copy fails the same at HEAD, noted on SPB-152).
- Brookfield: CHECK FAIL — identical to its proof run: flows:check and the 9 `test/S2` files that can't load without a build (SPB-175).
- Ameristar: CHECK FAIL — tests:quick PASS (937, 100 NOT RUN), css:verify PENDING (an SCSS edit not compiled by Studio Pro); flows:check FAIL, there before the upgrade (SPB-179).

**Background check (`spb-177-evidence/*-gate.txt`, `*-gate-status.txt`):** all four `--status gate` FAIL, each on the same causes as its quick check, plus: Titan Time reconcile ERROR on `Core.Account_New` (same verdict on the pre-upgrade engine, `tt-reconcile-on-1.9.0-head.txt`; SPB-178) and diff:reference PENDING (63 pages theme changed, SPB-178); WebCoQuote diff:reference stops on "AllQuotes has no reference" (SPB-152); Brookfield tests:background PENDING (all 12 NOT RUN), no reference set; Ameristar reconcile PENDING (6 stub pages), tests:background PASS 5 / 7 NOT RUN. lint PASS in all four. Nothing red is caused by the upgrade.

**Review (fresh context, medium):** no correctness bugs; 4 low findings, 3 taken, placeholder allow-list reasons kept per Gate 1 (`spb-177-evidence/review.txt`). Tidy commits TT cc238f8, WQ ffa800a; quick checks unchanged after (`*-check-after-review.txt`). Unstyled classes: decided with Josh at Gate 1 — allow-listed as known in all three projects, each real decision on SPB-173.

Evidence page: `reviews/spb-177-evidence.html`, waiting for Josh (then push Titan Time's and Ameristar's mirrors).

**Approved 2026-11-05** (Josh: "approved, push both and close it"). Pushed: titan-time-ui 8b57c59..cc238f8, ameristar-orion-x-mirror e8f329d..91a15f8. WebCoQuote and Brookfield mirrors are local-only (no remote).
