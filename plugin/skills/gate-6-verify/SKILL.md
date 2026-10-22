---
name: gate-6-verify
description: Gate 6 of the mendix-starter workflow — prove the change works with evidence, not claims. Error checks, unit tests run by Claude (Unit Testing remote API on localhost), a look at each changed screen in the running app as each affected role, new tests written without blind spots, and an honest report of anything not run. Use after Gate 5's fixes are in, or when Josh says "test it" / "gate 6".
---

# Gate 6 — prove it works

Report every result as **the call that ran and what it returned**, or as **NOT RUN** with what it
needs. "It passed" with no output is not a result.

## 1. Error check

`ped_check_errors` with no filter, after the last fix: the whole app clean, not only the
documents in the plan. Quote the result.

## 2. Unit tests

Needs the Unit Testing module and its remote API enabled in the **local** configuration only
(the model-setup step adds both). Until then, report **NOT RUN: no Unit Testing module yet**.

When present:
1. Start the app if it is not running (`execute_handler` → `mendix_app` `run`; poll `status`,
   then wait for the log at `/app-logs/app.log` to finish startup). On 11.15 the change is
   already saved, so the running app has it.
2. Start a run through the remote API on localhost only, wait for it, and read which tests ran and
   which failed. A test whose last-run time did not move **did not run**; say so.
3. A failure caused by this change is fixed now (each fix re-checked); a failure that was already
   there is reported, not hidden.

## 3. The changed screens, as each affected role

For every page in the plan's documents list, and every page that shows data the change affects:

1. With the app running, open it in the browser (the `claude-in-chrome` tools; on the titan
   account the extension runs in Brave).
2. Sign in as a test account for each role the change touches. If the app's security level is
   still "check nothing", there is no sign-in; say so, because role differences are then untested.
3. Do what the requirement says a user does. Report what you clicked, what you saw, and a
   screenshot of each changed screen. Say plainly what you did **not** exercise.

This is a one-off look, not a stored test suite.

## 4. Write the missing tests, without asking

Look for unit-test opportunities in the new logic and write them in Core → 995 Unit Tests, in a
folder mirroring the flow's folder, named `UT_<prefix>_<Target>_<Behaviour>`. No blind tests:
- the test calls the flow under test;
- editing a literal in that flow would turn it red;
- a Report Step comes before every assertion, and nothing asserts inside an error handler;
- it creates its own data and never commits an account.

Before listing a new test, re-read it and confirm all four. Then run it (step 2). For each new
test, state **shown red** (you saw it fail against a broken version) or **unproven** — never leave
it blank.

## 5. Report

```
ERROR CHECK  <result as returned>
UNIT TESTS   <N run, N passed, N failed — names of failures> | NOT RUN: <why>
SCREENS      <page — role — what was done and seen> | NOT RUN: <why>
NEW TESTS    <name — shown red | unproven>
NOT CHECKED  <anything the plan's "how we'll know it worked" lists that did not happen>
```

Then Gate 7. Update the plan's **Status**.
