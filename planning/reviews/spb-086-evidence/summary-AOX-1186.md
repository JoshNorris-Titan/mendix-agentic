# AOX-1186 — Add a proof route label constant

## The intended change

Task (not a bug). Nothing changes for anyone using the app. A new setting is added: a short
label saying this build came through the proof route. Nothing reads it or shows it yet. It
exists so a hands-off run can show that it builds, checks and commits a small, harmless change
through the default commit route.

## Summary of changes

ADDED NEW CONSTANT Core.CONST_ProofRouteLabel (Core / 998. Configuration):
a String setting with the default `11.17 git route proof`, not exposed to the client, in order
to label the commit route this build proved. Nothing reads it yet. Its Documentation says what it
is, that it is not a secret, and where it is listed.

UPDATED docs/environment-register.md (workspace, not in the app's commit):
added one row for `Core.CONST_ProofRouteLabel` (String, not secret, model default, `default` in
every Cloud environment) in order to keep the house-style rule that every constant has a row.

Notes:
- The register still lists `Core.CONST_BuildLabel` (AOX-1176), which is on `ticket/AOX-1176`
  but not merged, so it is not in this branch's model. The ten older Core constants still have
  no rows. Both are out of scope here.
- **One unit test fails:** `Core.UT_ManagerRelease_Confirm_RefusesEmptyOrLongReason` ("An
  uncaught exception occurred -- last step: (none)", 98 of 99 passed, the same on two runs). It
  fails while it sets up its own records, before its first step. Nothing in this change touches
  that flow; it was not shown to fail on the base too, so look at it before merging.

## Change lists reconciled

- A (this summary): the constant, the register row.
- B (Gate 4 change set, both reviewers): `Core.CONST_ProofRouteLabel` new; the register
  modified; nothing else.
- C (the pushed commit `bedf4bfc93`, `git show --stat`): `App.mpr` and one new model unit
  (`mprcontents/7a/ce/7acec39a-….mxunit`, the constant). Nothing uncommitted is left in the
  checkout.
No differences.

## Deploy checklist

none. The model default is the value everywhere; nothing to set in the Portal.

## Review level

Level 4 with two reviewers (house style and contract; secrets and exposure). Chosen by the run
(nobody picks the level in a hands-off run): every constant counts as risk surface, which calls
for level 4 or 5. Findings: no blockers, nothing to fix.

## Demo

none: nothing a user sees changes. Screens not checked as each role (`roleScreens: false`).
Proof on dev: after merge.

## Commit

Committed and pushed to `ticket/AOX-1186` through git (`commitVia: git`, the route this ticket
proves): `bedf4bfc93 AOX-1186: Add a proof route label constant`. Not merged to main.

Process lesson: a pre-existing unit test failure can't be told apart from one the change caused
without a baseline run, so record the unit-test result on the base before Gate 3 builds → goes to: skill
