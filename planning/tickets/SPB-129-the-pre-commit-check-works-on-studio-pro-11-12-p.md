---
id: SPB-129
title: The pre-commit check works on Studio Pro 11.12 projects, with lint and without unit tests
type: story
status: in-progress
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

- [ ] On a Studio Pro 11.12 project, where `changes.json` doesn't exist, the pre-commit check's change list still names every changed model document
- [ ] With `lint.enabled`, the pre-commit check runs lint, and a lint error stops the commit
- [ ] A project setting turns unit tests off; with it off no gate writes or asks for unit tests, and WebCoQuote sets it. `tests.unitFolder` is read where unit tests are written, or dropped from the settings list (SPB-125's half)
- [ ] A project can add its own checks to the pre-commit check through a setting, run in order, any failure stopping the commit; Titan Time's duplicated-region check and WebCoQuote's mirror gate are set up that way
- [ ] A project setting stops hands-off runs writing new end-to-end specs; Titan Time sets it
- [ ] Proven on proof copies of Titan Time and WebCoQuote (never their real checkouts' history), with the evidence in Notes; released as a suite version

## Notes

Groomed (2026-11-04, after SPB-163): criteria written from the Context; checked against suite 1.11.3 (`lint.enabled` and `tests.unitFolder` are in the settings reader and read by no step). Its unit-folder criterion covers half of SPB-125.

Gate 1 approved (2026-11-04, `planning/reviews/spb-129-gate-1.html`), recommended answers on all three: (1) lint stops a commit only on findings on elements this change touched that the lint register doesn't accept; (2) the new settings go on the proof copies only, and SPB-142 / SPB-153 set them on the real projects when they retire the copies; (3) on 11.12, an unsaved change means ask for a save and report the disk-reading checks as not run until then.
