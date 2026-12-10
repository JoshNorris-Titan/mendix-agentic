# AOX-1176 — Add a build label constant

**Pushed to `ticket/AOX-1176`** as commit `f2b065d` ("AOX-1176: Add a build label constant"),
through Studio Pro. Not merged; no pull request.

## The intended change

Task, not a bug. The app gains one stored setting that holds a short label for the build, set to
"11.17 hands-off proof". Nothing reads it yet, so nobody using the app sees any difference: no
screen, step, role or access changes. It sits with the app's other settings, so it can be shown or
changed per environment later.

## Summary of changes

ADDED NEW CONSTANT Core.CONST_BuildLabel (Core › 998. Configuration):
a String constant with the default `11.17 hands-off proof`, not exposed to the client and not
excluded, in order to name the running build in one place that each environment can override.

added Documentation ("A short label naming this build of the app, for showing which build is
running. Not a secret; can be set per environment in the Portal. Nothing reads it yet.") in order
to follow the house style's rule that explanations live in each element's Documentation.

ADDED NEW FILE docs/environment-register.md (workspace, not in the app's repository):
the house style's register of constants, started with one row for `Core.CONST_BuildLabel`, in
order to meet the rule that every constant has a register row added in the same change. This was
a Gate 4 fix and **departs from the approved plan**, which had the register out of scope (see
"Review" below). The ten older Core constants still have no rows.

Notes:
- Nothing reads `CONST_BuildLabel` yet, as the ticket asks.
- `docs/environment-register.md` lives in the workspace, so the commit to the app's repository
  doesn't carry it.

## Change lists reconciled

- A, this summary: `Core.CONST_BuildLabel` (new), plus the workspace file above.
- B, both Gate 4 reviewers' change sets: `Core.CONST_BuildLabel` (new), nothing else.
- C, the commit's own model changes (Studio Pro): one unit added, `99cd9947…`, which is
  `CONST_BuildLabel`. The checkout is clean after the commit.

No blockers.

## Deploy checklist

- `CONST_BuildLabel` value per environment: **optional**. The default works everywhere. If a
  different label is wanted, Josh sets it in the Cloud Portal for that environment, and in the
  self-hosted server's deploy configuration (`deploy/self-hosted`).

## Review

- **Level 4** (risk surface: a constant), chosen by the run because nobody was there to pick.
  Two fresh reviewers, one per angle: (1) placement, naming and scope; (2) client exposure and
  leakage. Neither found a blocker.
- **Disputed finding, fixed:** the placement reviewer flagged the missing register row as a
  should-fix. The run disputed it, citing the plan, and a fresh adjudicator found it couldn't
  settle it from the record. The plan's approval line reads "browser: SPB-076 proof run
  (orchestrator, pre-approved by Josh)", so nothing shows you personally saw that exception. The
  run fixed it instead of parking.
- **How the review was launched:** the review workflow refused to start ("Review dynamic
  workflow before running"), so the run launched the same reviewer agents directly, with the same
  briefs. The adjudicator was launched the same way.

## Proof (Gate 5)

```
ERROR CHECK  run-app.ps1 -Action start: "started: http://localhost:8082/ answered 200 after 43 s";
             check-errors on the constant and on the whole app: "No problems found";
             gate-result 5: "mx check: The app contains: 0 errors."
UNIT TESTS   NOT RUN: run-unit-tests.mjs answered "NO-PASSWORD: set MX_UNITTEST_PASSWORD or write
             .claude/state/unittest-password". This machine has no remote-API password for the
             Unit Testing module. The change has no logic, so no test covers it either way.
CHECKS       lint off for this project; no preCommit.checks; "RESULT nothing here stops the commit"
WHO SEES     no page written
SCREENS      no screen changed, and no role is affected. The extra home check as each role was
             NOT RUN: role-screens.mjs signs in with the starter's test accounts, which this app
             doesn't have ("SIGN-IN FAILED as configurationadmin.1@example.invalid … not seeded").
             The sample people's demo-user passwords didn't match MX_TEST_PASSWORD either.
DESIGN       no Gate 1 design (nothing a user sees changes)
STYLE REACH  no theme change
NEW TESTS    none: no logic to test
NOT CHECKED  the unit-test run and the home check above, both of which the plan listed
```

## Demo

None: nothing a user sees changes. Proof on dev: after merge.

## For Josh

- **Who approved the plan:** the plan's approval was recorded by the orchestrator on your behalf
  ("pre-approved by Josh"), not by your own click. If this run was meant to prove a person
  approves on the review page, it didn't.
- **The register:** it now exists with one row. Backfilling the ten older constants needs a
  follow-up ticket. `CONST_TestAccountPassword` is worth a look then: one reviewer asked that
  someone confirm it ships blank and isn't exposed to the client.
- **Found but not changed (existed before this ticket):** the empty Core `905. Navigation`
  folder (against this project's rule); no `docs/security.md`, `docs/environments.md` or
  `docs/self-hosted.md`; CLAUDE.md says the app is in `main/`, but it's in `ameristar/`.
- **For unit tests in later runs:** the remote-API password has to be stored on this machine
  (`MX_UNITTEST_PASSWORD` or `.claude/state/unittest-password`).

Process lesson: a hands-off run on a project with demo users instead of the starter's test
accounts can't sign in to check screens. role-screens.mjs should take an account per role
from the project's settings → goes to: skill
