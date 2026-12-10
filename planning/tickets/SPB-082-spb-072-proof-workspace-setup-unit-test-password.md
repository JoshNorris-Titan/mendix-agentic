---
id: SPB-082
title: "spb-072-proof workspace setup: unit-test password and roleScreens off"
type: chore
status: done
priority: P3
epic: 
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-082 — spb-072-proof workspace setup: unit-test password and roleScreens off

## Context

From SPB-076 (2026-12-09): the 11.17 Ameristar proof copy (C:/Users/Josh/Mendix/spb-072-proof) has no unit-test password and Ameristar lacks the starter's test accounts, so role sign-ins fail. Give it a unit-test password and workflow.roleScreens: false so Gate 5 proves more on the next run.

## Acceptance criteria

- [x] The proof copy's settings drop the `checkoutWrites` block and set `workflow.roleScreens: false`; config.mjs reports 0 problems (backup kept as .claude/mendix-project.json.before-spb-082)
- [x] A unit-test password is set as the private value of UnitTesting.RemoteApiPassword through private-value.ps1 and appears in no file in the checkout or evidence
- [x] run-unit-tests.mjs runs the tests with no environment variable (was NO-PASSWORD)

## Notes

2026-12-10 (autonomous session wave 1): no repo diff (the proof workspace is outside the repo).
- Evidence: planning/reviews/spb-082-evidence/setup-proof.txt. run-unit-tests.mjs ran 99 tests: 98 pass, 1 fail (Core.UT_ManagerRelease_Confirm_RefusesEmptyOrLongReason, already failing in the copy; a project matter, not the suite).
- Used by SPB-086's run: Gate 5 ran the unit tests with this password.
