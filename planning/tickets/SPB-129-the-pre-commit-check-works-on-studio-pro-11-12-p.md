---
id: SPB-129
title: The pre-commit check works on Studio Pro 11.12 projects, with lint and without unit tests
type: story
status: done
priority: P1
epic: SPB-097
estimate: M
assignee: josh
labels: []
depends_on: [SPB-112]
requested_by: 
---



# SPB-129 — The pre-commit check works on Studio Pro 11.12 projects, with lint and without unit tests

## Context

Split from SPB-112's sort (rows pc1-pc4, pc7, pc11). Both Titan Time and WebCoQuote run 11.12.2, where changes.json doesn't exist, so the suite's change list is incomplete; no step runs lint when lint.enabled; WebCoQuote has no unit tests by Josh's decision (2026-10-15) but the suite writes them; tests.unitFolder is read by nothing; each project runs its own extra check here (Titan's duplicated-region check, WebCoQuote's mirror gate); hands-off runs write new e2e specs, against Titan's no-new-spec rule.

## Acceptance criteria

- [x] On a Studio Pro 11.12 project, where `changes.json` doesn't exist, the pre-commit check's change list still names every changed model document
- [x] With `lint.enabled`, the pre-commit check runs lint, and a lint error stops the commit
- [x] A project setting turns unit tests off; with it off no gate writes or asks for unit tests, and WebCoQuote sets it. `tests.unitFolder` is read where unit tests are written, or dropped from the settings list (SPB-125's half)
- [x] A project can add its own checks to the pre-commit check through a setting, run in order, any failure stopping the commit; Titan Time's duplicated-region check and WebCoQuote's mirror gate are set up that way
- [x] A project setting stops hands-off runs writing new end-to-end specs; Titan Time sets it
- [x] Proven on proof copies of Titan Time and WebCoQuote (never their real checkouts' history), with the evidence in Notes; released as a suite version

## Notes

Groomed (2026-11-04, after SPB-163): criteria written from the Context; checked against suite 1.11.3 (`lint.enabled` and `tests.unitFolder` are in the settings reader and read by no step). Its unit-folder criterion covers half of SPB-125.

Gate 1 approved (2026-11-04, `planning/reviews/spb-129-gate-1.html`), recommended answers on all three: (1) lint stops a commit only on findings on elements this change touched that the lint register doesn't accept; (2) the new settings go on the proof copies only, and SPB-142 / SPB-153 set them on the real projects when they retire the copies; (3) on 11.12, an unsaved change means ask for a save and report the disk-reading checks as not run until then.

Built and proven (2026-11-04), suite 1.14.0. Evidence in `planning/reviews/spb-129-evidence/`, page `planning/reviews/spb-129-evidence.html`:

- **Change list on 11.12:** `pre-commit-check/scripts/change-set.mjs` names every changed document from the saved model. On tt-proof, `--base HEAD~3` lists 26 documents by module, folder and name, with 2 other files (`tt-1-checks.txt`); on wq-proof it lists the one uncommitted page, `SalesQuotation.RFQ_Worklist` (`wq-2-rules-beside-app.txt`).
- **Lint stops the commit:** `project-checks.mjs` on tt-proof (`--base HEAD~3`) reports 11 new findings on touched elements, sets aside 7 that were already there, and exits 1 with `STOP`. On a clean model it exits 0 (`tt-2-pass.txt`). On wq-proof, before the rules were moved beside the app, it reported `MISPLACED` and `CAN'T TRUST` and exited 1 (`wq-1-misplaced.txt`).
- **Unit tests off / test folder:** the `tests.unit` setting, and `tests.unitFolder`, which is now read by `find-affected-tests.mjs`, `run-unit-tests.mjs`, Gate 6 and the pre-commit references. wq-proof sets `tests.unit: false`, and its session-start note says so (`session-notes.txt`).
- **Project checks:** `preCommit.checks`. tt-proof's mirrored-regions check gives `PASS`; wq-proof's `npm run gate` gives `FAIL`, which stops the commit (a real mismatch from the proof copy's uncommitted page change). A hands-off run's `gate-result.mjs 6 green` runs the same script.
- **No new end-to-end specs:** `tests.newEndToEnd: false` on tt-proof. `addedTestFiles` on a working copy of its tests repo lists the added spec and not the edited one (`tt-3-new-spec.txt`); `commit.mjs` refuses on it.
- **Tests and release:** 242 of 242 suite tests pass (`suite-tests.txt`). Version 1.14.0 and its CHANGELOG entry. A fresh-context review found 9 issues; all were fixed, with tests, before the final runs.
- **Decisions (two-way doors):** every project check runs even after one fails, so Josh sees them all. Lint stops on findings of any severity that the change brought, as WebCoQuote's own copy did.
- **Found along the way:** mxcli loads project rules only from beside the `.mpr`, so WebCoQuote's lint has run only the built-in rules (noted in SPB-153). The suite's CUSTOM002 rule flagged its own `UT_` tests (fixed). `lint-register.mjs --command` printed a path mxcli can't open (fixed).

Approved by Josh on the evidence page (2026-11-04): "Approved, close it".
