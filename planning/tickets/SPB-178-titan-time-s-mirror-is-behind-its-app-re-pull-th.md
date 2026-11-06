---
id: SPB-178
title: "Titan Time's mirror is behind its app: re-pull the flows and reshoot the mixed reference set"
type: bug
status: done
priority: P2
epic: SPB-097
estimate: S
assignee: josh
labels: [titan-time]
depends_on: []
requested_by: 
---

# SPB-178 — Titan Time's mirror is behind its app: re-pull the flows and reshoot the mixed reference set

## Context

Found by SPB-177 on the real Titan Time mirror (`ui/`) under suite 1.17.0, both there before the upgrade:

- `flows:check` FAIL: 3 generated flow files drifted from the model. `Main/ACT_AssignmentEntryChangeStatus.ts` differs (the model's activity caption is now "Exported?"), `Main/DS_GetStatusOptions.ts` is no longer in scope, and the index counts 249 flows, not 250. The checkout's model was committed at 2026-11-04 17:31 and 19:45 UTC, after the mirror's flows were last generated (97f875b, 17:04 UTC).
- `test/suite/P0/reference.test.ts` "every page was shot with the same served stylesheets": the reference set holds 4 stylesheet sets among its pages (56 / 4 / 3 / 2). The project's old copy of the test fails the same way at the mirror's HEAD.

- `reconcile` (background check) ERROR on `Core.Account_New`: `txtEmail` is a new TextBox without the model's validation property. The pre-upgrade engine at HEAD gives the same verdict (`reviews/spb-177-evidence/tt-reconcile-on-1.9.0-head.txt`). The flows drift also shows on the pre-upgrade engine.

The first two make Titan Time's quick check red on top of SPB-141's own failures.

## Acceptance criteria

- [x] The mirror's flows are regenerated from the current model (`npm run flows:generate`), any behaviour the change needs is checked against the app, and `flows:check` is PASS
- [x] The reference set is reshot on one stylesheet build (`npm run diff -- --update-reference`) after Josh approves the pictures that moved, and the P0 stylesheet test passes
- [x] `reconcile` has no ERROR: `Core.Account_New`'s `txtEmail` either gets the model's shape or the page is re-pulled
- [x] Titan Time's `npm run check` shows only SPB-141's failures, the output in Notes

## Notes

Closed 2026-11-06: Titan Time ui e880c3a (+ 331e541 ticket-number fix), pushed. flows:check SAME (254 files); reconcile in-sync 64, ahead 1 (ConsultantDashboard's pending TT-728 news card), error 0; reference set reshot on one stylesheet build, P0 reference 89/89. Fresh-context review viewed all 18 moved pictures: every move explained (sample data, news card, Report_OnProject date columns, TT-812 Copy Tasks button, TT-800 Reports menu), none a regression - approved by the orchestrator under Josh's delegation. Evidence planning/reviews/spb-178-evidence/.
