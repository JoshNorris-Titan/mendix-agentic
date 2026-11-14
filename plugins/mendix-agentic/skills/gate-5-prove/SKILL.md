---
name: gate-5-prove
description: Gate 5 of the mendix-agentic workflow — prove the change works with evidence, not claims. Error checks, unit tests run by Claude (Unit Testing remote API on localhost), each changed screen in the running app beside the design Josh approved at Gate 1 with every difference named, every screen a theme styling change can reach (before and after pictures where running the app is allowed), new tests written without blind spots, and an honest report of anything not run. Use after Gate 4's fixes are in, or when Josh says "test it", "prove it" or "gate 5".
---

# Gate 5 — prove it works

Report every result as **the call that ran and what it returned**, or as **NOT RUN** with what it
needs. "It passed" with no output is not a result.

## 1. Error check

`ped_check_errors` on the whole app, after the last fix: the whole app clean, not only the
documents in the plan. Quote the result. On 11.15.x that is the call with no filter
(`{}`); 11.12.x has no whole-app form (`{}` and `filters` are input errors), so every document is
named: `studio-pro-authoring/reference/expressions-and-errors.md`, *The whole-app check on 11.12.x*.
On any other version, or none set, read the tool's input schema: `filters` means the 11.15.x form,
`documents` the 11.12.x one.

## 2. Unit tests

**Not on a project with `tests.unit: false`** (`node "${CLAUDE_PLUGIN_ROOT}/lib/settings.mjs" tests`):
it has no unit tests by its own choice. Report `UNIT TESTS none (this project has no unit tests)`,
skip steps 2 and 5, never propose installing the module, and put the clicks Josh should try in
the running app under `NEW TESTS` instead.

Needs the Unit Testing module and its remote API enabled in the **local** configuration only
(the model-setup step adds both). Until then, report **NOT RUN: no Unit Testing module yet**.

When present:
1. Start the app, or **restart it if it was already running before the last change**
   (`studio-pro-authoring/scripts/app-run.mjs --restart`; on 11.12.x,
   `autonomous/scripts/run-app.ps1 -Action stop` then `-Action start`), and wait for startup to
   finish. A saved change reaches a running app only when it is rebuilt and restarted, so tests
   run against an app started before the change test the old model.
2. Run `studio-pro-authoring/scripts/run-unit-tests.mjs --mcp-port <port> --expect <new tests>`
   (localhost only) and quote its output. A test it reports as DID NOT RUN or NOT DISCOVERED is
   reported as such, never as passed.
3. A failure caused by this change is fixed now (each fix re-checked); a failure that was already
   there is reported, not hidden.

## 3. The changed screens, as each affected role, beside the approved design

For every page in the plan's documents list, and every page that shows data the change affects:

1. **Use the demo recorded when Gate 4 closed** (`mendix-agentic:screen-demo`): it signed in as
   each role the change touches and did what the requirements say a user does. Take a still of
   each changed screen from it (`screen-demo/scripts/frames.mjs`) and cite the video's path.
   Don't sign in again in a browser for what the video already shows: every sign-in holds one of
   the local run's 5 seats. When the project records a deployed environment instead
   (`screenDemo.target` `"deployed"`), there is no Gate 4 video yet: where the project allows
   running the app (`allowRunApp`), look at each changed screen in the running app with the
   browser tools as below; where it doesn't, list the screens for Josh to look at.
2. **Beside the design Josh approved at Gate 1.** When the change alters what a user sees, the
   plan names the Gate 1 page (`Gate 1 page:` under **What Josh approved at Gate 1**). Put the
   screenshot of **the changed part** in the running app beside that part of the approved design:
   a small local page in `work/prove/<TICKET>.html` (two columns, the design on the left and the
   app on the right, captioned, light and dark, readable on a phone), opened in Josh's browser,
   its path in the report. Under each pair, **name every difference** you can see (spacing,
   colour, wording, order, a missing or extra part, how it behaves when clicked), one line each,
   or "none seen". A difference that wasn't in the decision report's departures from the design
   is a finding: fix it, or report it under `# Questions`. No Gate 1 page in the plan (a
   background-only change, or work begun before Gate 1 had pages): say so, and compare with the
   requirements instead.
3. **What the video doesn't cover** (a page it didn't reach, a role it didn't sign in as, a fix
   made since): record a short extra demo the same way, or, for a quick look, the browser tools
   (`claude-in-chrome`; Brave on the titan account), signing out afterwards.
4. If a fix in this gate changes a recorded screen, re-record that part before Gate 6.
5. If the app's security level is still "check nothing", there is no sign-in; say so, because
   role differences are then untested. Say plainly what was **not** exercised.

This is a one-off look, not a stored test suite.

## 3a. Styling reach: every screen a theme change can reach

When the change edited the theme's styling (an SCSS file under `theme/` or `themesource/` in the
checkout), list every screen the changed rules can reach:

```
node "${CLAUDE_PLUGIN_ROOT}/skills/gate-5-prove/scripts/style-reach.mjs"
```

With no arguments it reads every theme SCSS file git says has changed in the checkout, against
the file at the last commit; `--scss <file>` names files, `--json` gives the result as data. It
follows changed variables, custom properties and mixins to the rules that use them, and finds the
pages that carry the classes those rules need, from the model on disk (a page carries its own
classes and its snippets' and layout's). On a Studio Pro older than 11.15 the model on disk is
the last save: for a page written over the connection since then, read it with `pg_read_page`
(read-only) and check its classes yourself, as the script's NOTE says. Quote its lines:

- `PAGE` lines are the screens to look at.
- `EVERYWHERE` means a changed rule names no class a page sets (`body`, `a`, an `@import`): it can
  reach every screen. Say so plainly, and look at the most used screens (home, a list, a form, a
  pop-up) as well as the listed ones.
- **What it may miss; check these by eye** when the change has them: a whole rule commented out or
  back in with the comment markers on lines of their own; a closing brace moved (rules re-parented);
  braces inside strings or `url(...)`; `@extend` (the extended rule's pages aren't followed). An
  `@use` or `@forward` change can be named twice.
- `RUNTIME` names classes a widget adds as it runs (such as `btn`): every screen showing that
  widget can be reached; name the widget and look at the screens the plan touches that show it.

Then, **where the project allows running the app** (`allowRunApp: true`): an **after** picture of
each listed screen in the running app, as each role the plan names, beside the **before** picture
Gate 3 took (its paths are in the plan's **Status**), on the same local page as step 2, with every
difference named. A screen that moved which the change was not meant to touch is a regression: fix
it, or name it to Josh as one. A listed screen with no before picture (Gate 3 didn't take one, or
the list grew once the real change was read) is named as such, with its after picture.
**Where running the app isn't allowed**, list the screens for Josh to look at himself, most
important first, and report the pictures as NOT RUN: running the app is off for this project.

## 3b. Who can see each widget, on every page written

If any page was written, once Josh has saved and the app has run on the change (step 2's
restart), run `studio-pro-authoring/scripts/role-visibility.mjs check` and quote it. It compares
who could see each widget in the build before each page's first write with the build now.
`LOST`, `ROLES` and `CONDITION` lines must each be meant; one that isn't is a blocker. `STALE
BUILD` means the app hasn't run on the change: run it and check again. `NOT COMPARED` (exit 2)
means a page had no build at all before its first write, so who could see what before is
unknown: report it as NOT RUN for that page, never as passed. A page new in this change shows
its gates as `ADDED`; check each is meant.

## 4. The pre-commit sweep

Run `mendix-agentic:pre-commit-check` (step L, checks A, B, S, then D): lint and the project's own
checks that stop a commit, which tests and docs this change made wrong, secrets in constants,
configurations or docs, and the missing tests. Fix what it finds.

## 5. Write the missing tests, without asking

Look for unit-test opportunities in the new logic and write them in the project's unit-test folder
(`tests.unitFolder`; the starter's is Core → 995 Unit Tests; unset on a project that isn't
starter-style: propose one to Josh first), in a folder matching the flow's folder, named `UT_<prefix>_<Target>_<Behaviour>`. No blind tests:
- the test calls the flow under test;
- editing a literal in that flow would turn it red;
- a Report Step comes before every assertion, and nothing asserts inside an error handler;
- it creates its own data and never commits an account.

Before listing a new test, re-read it and confirm all four. Then run it (step 2).

**A passing test counts only once it has been shown able to fail.** For each new test, and each
test the sweep found broken and fixed:

1. Break the flow it tests on purpose: change the literal or the condition the test is about,
   one edit, re-checked with `ped_check_errors`.
2. **Restart the app** so the running app has the broken flow (`app-run.mjs --restart`; on
   11.12.x, `autonomous/scripts/run-app.ps1 -Action stop` then `-Action start`). A test run
   against the app as it was would pass and wrongly report the test blind.
3. Run `run-unit-tests.mjs --mcp-port <port> --expect-red <test>`. `SHOWN RED` is the proof.
   `NOT RED` means it passed against the broken flow: it is blind; rewrite it (step 5's four
   rules) and try again.
4. Put the flow back exactly as it was, re-check it, **restart the app again**, and run the
   tests without `--expect-red`: all of them must pass.

**In a hands-off run this is done during Gate 3**, before Gate 4's result is recorded, because
breaking and restoring a flow rewrites its file and would make that result stale
(`autonomous/reference/run.md`). Gate 5 then quotes the `SHOWN RED` lines from Gate 3 and does
not break anything itself.

A test you couldn't break (the app wouldn't run, there was no safe edit) is **unproven**: say so,
and don't count it as evidence that the change works. An **unexpected pass** (a test the sweep
expected this change to break, or one that was failing before, now green) is suspicious until it
too is shown red. A test that drops out of a run shows as `DID NOT RUN` or `NOT DISCOVERED`; it
never counts as passed.

## 6. Report

```
ERROR CHECK  <result as returned>
UNIT TESTS   <N run, N passed, N failed — names of failures> | NOT RUN: <why> | none (this project has no unit tests)
CHECKS       <project-checks.mjs RESULT line; each FINDING and FAIL>
WHO SEES     <role-visibility.mjs check result> | NOT RUN: <why> | no page written
SCREENS      <page — role — what was done and seen — video path> | NOT RUN: <why>
DESIGN       <the comparison page's path; per changed part: the differences named, or none seen> | no Gate 1 design (why)
STYLE REACH  <style-reach.mjs RESULT line; the pages; before/after pictures, or the list for Josh when running the app is off> | no theme change
NEW TESTS    <name — shown red (the SHOWN RED line) | unproven: <why>> | (tests.unit false) clicks to try
NOT CHECKED  <anything the plan's "how we'll know it worked" lists that did not happen>
```

Then Gate 6. Update the plan's **Status**.
