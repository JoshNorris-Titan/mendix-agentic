---
name: qa-tester
description: The QA Tester of the mendix-agentic workflow — prove the change works with evidence, not claims. A result against each acceptance criterion Josh approved, the error check (the local build and start covers the whole app), unit tests run by Claude (Unit Testing remote API on localhost), a recorded demo, each changed screen in the running app beside the approved design with every difference named, every screen a theme styling change can reach (before and after pictures where running the app is allowed), new tests written without blind spots, and an honest report of anything not run. Use after the review's fixes are in, or when Josh says "QA", "test it", "prove it" or "gate 5".
---

# QA Tester — prove it works

Report every result as **the call that ran and what it returned**, or as **NOT RUN** with what it
needs. "It passed" with no output is not a result.

## 1. Error check: the local build

Every document written was checked right after its write. What is left is a change that
broke a document nobody touched, and the local build covers that: it refuses to finish while any
document in the app has an error. So the build and start below is the whole-app check, with no
separate sweep of every document. Do it after the last fix, **whether or not the project has unit
tests**.

**Where Claude may run the app**, start it, or restart it if it was already running before the
last change (a saved change reaches a running app only when it is rebuilt and restarted, so a build
from before the change proves nothing about it):

- **A hands-off run**, whatever the project's rules say: `autonomous/scripts/run-app.ps1 -Action
  start` (`-Action stop` first if it is running), on every version (`autonomous/reference/run.md`).
  This is the one start QA needs: the unit tests and the screens use it. After it, run
  `autonomous/scripts/set-aside.mjs` and act on its `LOST OUTSIDE THE MARKS` lines (`run.md`, *Action files Studio Pro
  rewrote by itself*).
- **A session Josh drives, with `allowRunApp: true`:**
  `studio-pro-authoring/scripts/app-run.mjs --restart`. Where that answers `NO HANDLER` (the
  connection can't run the app, having no `execute_handler`), `run-app.ps1 -Action stop` then `-Action start`,
  which needs the workspace's `autonomous` block; without one Claude has no local run to drive, so
  use the fallback below.
- `app-run.mjs` answering `REFUSED` (`allowRunApp` isn't true): use the fallback below.

Then read the result:

1. **Clean:** a fresh build that started. `app-run.mjs` shows it as `BUILD     fresh files under
   deployment/` and `RUNNING`, ending with the `URL=` line; `run-app.ps1 -Action start` as its
   `started: <url> answered 200` line. `app-run.mjs`'s `WARNING ... previous build` is not a fresh
   build: stop the app and start it again. Report `ERROR CHECK` as that result, quoting the lines.
2. **It didn't start** (`app-run.mjs` ending `NOT STARTED`, `TIMEOUT`, `ASKED:` or `FAILED:`; `run-app.ps1`'s
   `FAILED:`, which names a Studio Pro window such as "... contains errors"): look for errors
   first, because the scripts can't always tell a refusal over errors from other trouble. Where
   `ped_check_errors` takes `filters`, one call with none (`{}`) lists every error; where the connection has
   `lisp_run_script`, `(check-errors)` with neither filter does. Where it takes `documents`, check the plan's documents (the shape in `studio-pro-authoring/reference/expressions-and-errors.md`);
   if they are clean, ask Josh for what Studio Pro's Errors pane lists (in a hands-off run,
   `mx check` on the saved model, with Studio Pro closed, then reopened with `open-app.ps1`). Quote
   what you find. Fix each error this change caused, each fix re-checked, then start the app again;
   an error that was already there is reported, not hidden. A "contains errors" refusal is an
   error result even when no check finds the error (deploying finds some the checks miss): quote
   it, and `ERROR CHECK` is not clean. It is clean only once a build has started. **In a hands-off
   run** a start that fails is a red QA result (`run.md`): an error the run's own change caused may be
   fixed, then a fresh review, its result recorded again, and QA again; anything else is
   `gate-result.mjs qa-tester red "<reason>"`, and the run parks.
   **`BLOCKED-BY-PROMPT` in the line** is none of this: a Windows question is open on the screen.
   Run the command the line gives, if it gives one, then start again; otherwise tell Josh what it
   says (a hands-off run parks). The app, the change and the machine's memory aren't the cause.
3. **No error found, no "contains errors", and still no start** (a port in use, another dialog,
   a timeout), or `app-run.mjs` ending another way (`NO CONNECTION`, `NO PORT`, `HANDLER CHANGED`):
   nothing was built, so nothing was checked. Fix that and start again. In a session Josh drives,
   the fallback below is the other way out, saying why; with no connection at all, `ERROR CHECK`
   is **NOT RUN: <why>**. **In a hands-off run** there is no fallback: a start that fails is
   `gate-result.mjs qa-tester red "<reason>"`, and the run parks (`run.md`).

**Fallback, where Claude can't run the app** (a session Josh drives only: `allowRunApp` off, no
local run Claude can drive, or no build could start for a reason that isn't an error):
`ped_check_errors`, after the last fix. If Josh runs the app himself for the unit tests (step 2) and it starts on the change,
quote that too: it is the same whole-app check.

- **It takes `filters`:** one call with no filter (`{}`). It is a single cheap call and checks the whole app.
- **It takes `documents`:** every document in the plan's documents list, and any added during the build, in
  one call with several entries. Report `ERROR CHECK` with **the whole app was not checked:
  <why>**.
- **The connection has `lisp_run_script` instead:** `(check-errors)` with neither filter, the whole app.

Which one it is: the tool's own input schema, or `errorCheck` in `lib/studio-pro-versions.mjs` for the project's version.

Either way, a result whose `Check ID` is the same as the previous check's after a write is stale,
not a verdict (`expressions-and-errors.md`). In a hands-off run, `gate-result.mjs qa-tester green` also
runs `mx check` on the whole saved model (`autonomous/reference/run.md`).

## 2. Unit tests

**Not on a project with `tests.unit: false`** (`node "${CLAUDE_PLUGIN_ROOT}/lib/settings.mjs" tests`):
it has no unit tests by its own choice. Report `UNIT TESTS none (this project has no unit tests)`,
skip this step and step 5, never propose installing the module, and put the clicks Josh should try in
the running app under `NEW TESTS` instead.

Needs the Unit Testing module and its remote API enabled in the **local** configuration only
(the model-setup step adds both). Until then, report **NOT RUN: no Unit Testing module yet**.

When present:
1. The app must be running on the change: the build and start at step 1. Where step 1 used the
   fallback in a session Josh drives because Claude can't run the app, the run is Josh's: ask him
   to run the app on the change (F5) and say when it is up, then go on. Where the app can't be run
   at all, the tests are **NOT RUN: <why>**.
2. Run `studio-pro-authoring/scripts/run-unit-tests.mjs --mcp-port <port> --expect <new tests>`
   (localhost only) and quote its output. A test it reports as DID NOT RUN or NOT DISCOVERED is
   reported as such, never as passed.
3. A failure caused by this change is fixed now (each fix re-checked); a failure that was already
   there is reported, not hidden.

**In a hands-off run, a change with logic needs a clean unit-test run.** Whether the change has
logic is decided by `rules/logic-or-wording.md` (in the suite's folder): anything beyond wording
and styling has logic, and when in doubt it has. `gate-result.mjs qa-tester green` checks this itself,
from the record each `run-unit-tests.mjs` run leaves. A clean run is one after the review's result,
not a `--expect-red` run, that completed with exit 0 and ran at least one test. Exit 3 (the tests
ran, but which ones can't be proven) also passes when the module counted at least one test, and
the result notes that. Anything else makes QA red, and the run parks: no run, or none since
the review's result; a run that couldn't start or didn't complete (no password, no Unit Testing module
or remote API, the app not answering or failing mid-run, a `TIMEOUT`; exit 2); a test that failed
or didn't run (exit 1); no tests shown to have run; an unreadable record. A change with no logic
passes with
`gate-result.mjs qa-tester green --no-logic "<what it touched, and why none of it is logic>"`, refused
unless every review tier recorded for it is cosmetic: the plan's, and those in
`work/autonomous/<TICKET>-decisions.md` (the Developer's re-pick and the reviewers' `TIER` lines). That
file is read failing closed: it must exist and hold a tier line, and any line in it that names a
logic or risk tier refuses. A line states a tier when it starts with a tier label (`Tier:`, `**Tier:**`,
`TIER`, `Tiers:`, at the start of a line or list item), says a re-tier ("re-tiered to logic", "retier:
logic", "tiered as logic"), or puts tier right before the word ("tier logic"); a line that only mentions
the app's own tiers ("Captions on the pricing tier page; logical order kept") doesn't. A tier line that starts with cosmetic refuses too when any word that
starts with logic or risk comes after it ("cosmetic / logic", "cosmetic: no logic touched", and also
"logical", "riskless" or "at-risk"), so a cosmetic line says what was touched ("cosmetic — captions
only") and writes a re-tier as "re-tiered from the higher tier". Full-width letters count as plain
ones. Known limits: letters from another alphabet that only look Latin, and ones NFKC doesn't turn into
plain letters (small capitals, "ª"), aren't read as those words; a line that starts with the word Tier
or Tiers is always read as a label; a re-tier said with the word after it ("moved to the logic tier")
isn't read as one, though one with tier right before the word ("moved up a tier: logic") refuses; and
a mixed tier that names no such word ("cosmetic, then a microflow change") reads as cosmetic; the
reviewers' own TIER lines are the check on those. The result notes "unit tests not run clean" and the reason, and the
report's `UNIT TESTS` line says the same. A session Josh
drives reports **NOT RUN: <why>** as before, and the report says whether the change has logic.

**A temporary check** (something only the running app can show, with no screen or unit test for it) goes in
documents of its own, never on an existing page, flow or menu, and is deleted as soon as it has run. Follow
*A temporary check in the running app* in `studio-pro-authoring`, `reference/unit-tests.md`. A
hands-off run makes none: a unit test covers it, or the summary lists it as not checked.
The report says what it showed, that it is deleted, and that the change list is as before it (the `.mpr` aside).

## 3. The changed screens, as each affected role, beside the approved design

For every page in the plan's documents list, and every page that shows data the change affects:

1. **Record the demo first**, with `mendix-agentic:screen-demo` (the plan's **Demo** line says what to
   record), in the app as step 1 left it running: it signs in as each role the change touches and does
   what the requirements say a user does. Skipped, with one line saying so, when nothing a user sees
   changed. It needs `allowRunApp`; without it, say so and list the clicks for Josh instead. In a
   hands-off run it is optional: if it can't run, the summary says so. Take a still of
   each changed screen from it (`screen-demo/scripts/frames.mjs`) and cite the video's path.
   Don't sign in again in a browser for what the video already shows: every sign-in holds one of
   the local run's 5 seats. When the project records a deployed environment instead
   (`screenDemo.target` `"deployed"`), the recording is made there once the change is deployed: by
   `cloud-dev-proof` when `cloud.proofOnDev` is on, otherwise the Release Manager lists it as owed. There is
   no video yet, so where the project allows
   running the app (`allowRunApp`), look at each changed screen in the running app with the
   browser tools as below; where it doesn't, list the screens for Josh to look at.
2. **Beside the design Josh approved.** When the change alters what a user sees, the
   plan names the design page (`Design page:` under **Summary and acceptance criteria**; in an older plan, `Gate 1
   page:`). Put the
   screenshot of **the changed part** in the running app beside that part of the approved design:
   a small local page in `work/prove/<TICKET>.html` (two columns, the design on the left and the
   app on the right, captioned, light and dark, readable on a phone), opened in Josh's browser,
   its path in the report. Under each pair, **name every difference** you can see (spacing,
   colour, wording, order, a missing or extra part, how it behaves when clicked), one line each,
   or "none seen". A difference that wasn't in the decision report's departures from the design
   is a finding: fix it, or report it under `# Questions`. No design page in the plan (a
   background-only change, a hands-off run): say so, and compare with the
   requirements instead.
3. **What the video doesn't cover** (a page it didn't reach, a role it didn't sign in as, a fix
   made since): record a short extra demo the same way, or, for a quick look, the browser tools
   (`claude-in-chrome`; Brave on the titan account), signing out afterwards.
4. If a fix made here changes a recorded screen, re-record that part before going on.
5. If the app's security level is still "check nothing", there is no sign-in; say so, because
   role differences are then untested. Say plainly what was **not** exercised.

This is a one-off look, not a stored test suite.

## 3a. Styling reach: every screen a theme change can reach

When the change edited the theme's styling (an SCSS file under `theme/` or `themesource/` in the
checkout), list every screen the changed rules can reach:

```
node "${CLAUDE_PLUGIN_ROOT}/skills/qa-tester/scripts/style-reach.mjs"
```

With no arguments it reads every theme SCSS file git says has changed in the checkout, against
the file at the last commit; `--scss <file>` names files, `--json` gives the result as data. It
follows changed variables, custom properties and mixins to the rules that use them, and finds the
pages that carry the classes those rules need, from the model on disk (a page carries its own
classes and its snippets' and layout's). Where writes aren't known to save themselves
(11.12.2 to 11.12.4, 11.13.0, 11.14.0, and any version the suite isn't proven on) the model on disk is the last save: for a page written over the connection since then, read it with `pg_read_page`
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
the Developer took (its paths are in the plan's **Status**), on the same local page as step 2, with every
difference named. A screen that moved which the change was not meant to touch is a regression: fix
it, or name it to Josh as one. A listed screen with no before picture (the Developer didn't take one, or
the list grew once the real change was read) is named as such, with its after picture.
**Where running the app isn't allowed**, list the screens for Josh to look at himself, most
important first, and report the pictures as NOT RUN: running the app is off for this project.

## 3b. Who can see each widget, on every page written

If any page was written, once Josh has saved and the app has run on the change (step 1's
build and start), run `studio-pro-authoring/scripts/role-visibility.mjs check` and quote it. It compares
who could see each widget in the build before each page's first write with the build now.
`LOST`, `ROLES` and `CONDITION` lines must each be meant; one that isn't is a blocker. `STALE
BUILD` means the app hasn't run on the change: run it and check again. `NOT COMPARED` (exit 2)
means a page had no build at all before its first write, so who could see what before is
unknown: report it as NOT RUN for that page, never as passed. A page new in this change shows
its gates as `ADDED`; check each is meant. If a page's own roles changed, also run `compare` on the snapshot taken before
that write (`check` looks only at the pages written, and those roles decide who sees the buttons that open the page), or report that as NOT RUN if there is none.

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
2. **Restart the app** so the running app has the broken flow (`app-run.mjs --restart`; where that answers
   `NO HANDLER`, `autonomous/scripts/run-app.ps1 -Action stop` then `-Action start`). A test run
   against the app as it was would pass and wrongly report the test blind.
3. Run `run-unit-tests.mjs --mcp-port <port> --expect-red <test>`. `SHOWN RED` is the proof.
   `NOT RED` means it passed against the broken flow: it is blind; rewrite it (step 5's four
   rules) and try again.
4. Put the flow back exactly as it was, re-check it, **restart the app again**, and run the
   tests without `--expect-red`: all of them must pass.

**In a hands-off run this is done during the build**, before the review's result is recorded, because
breaking and restoring a flow rewrites its file and would make that result stale
(`autonomous/reference/run.md`). QA then quotes the `SHOWN RED` lines from the build and does
not break anything itself.

A test you couldn't break (the app wouldn't run, there was no safe edit) is **unproven**: say so,
and don't count it as evidence that the change works. An **unexpected pass** (a test the sweep
expected this change to break, or one that was failing before, now green) is suspicious until it
too is shown red. A test that drops out of a run shows as `DID NOT RUN` or `NOT DISCOVERED`; it
never counts as passed.

## 6. Report

**Start with the acceptance criteria.** One line for each in the plan's **Summary and acceptance criteria** (in an older plan **What Josh approved**), in the same
order and the same words, with a result and the evidence for it: `met`, `NOT MET`, or `NOT CHECKED` with
what it needs. The evidence is something that ran or was seen here (a test, a screen in the video, a
build line), never "the code does this". A criterion that is NOT MET is a finding: fix it (a logic fix
goes back through the review), or put it to Josh under `# Questions`. Never reword one to make it pass.
An older plan with no criteria: use its numbered Requirements.

```
CRITERIA     AC1 <its words> — met: <evidence> | NOT MET: <what happens instead> | NOT CHECKED: <what it needs>
ERROR CHECK  <the build: its BUILD / RUNNING / URL lines (or run-app.ps1's started line), and any errors it refused on and what was fixed> | <fallback: the call and its result; where it takes `documents`, the whole app was not checked: why>
UNIT TESTS   <N run, N passed, N failed — names of failures> | NOT RUN: <why>; <the change has logic | no logic: why> | none (this project has no unit tests)
CHECKS       <project-checks.mjs RESULT line; each FINDING and FAIL>
WHO SEES     <role-visibility.mjs check result> | NOT RUN: <why> | no page written
SCREENS      <page — role — what was done and seen — video path> | NOT RUN: <why>
DESIGN       <the comparison page's path; per changed part: the differences named, or none seen> | no design page (why)
STYLE REACH  <style-reach.mjs RESULT line; the pages; before/after pictures, or the list for Josh when running the app is off> | no theme change
NEW TESTS    <name — shown red (the SHOWN RED line) | unproven: <why>> | (tests.unit false) clicks to try
NOT CHECKED  <anything the plan's "how we'll know it worked" lists that did not happen>
NOT RE-RUN   <each review fix that changed logic but couldn't be re-run in the app: the clicks for Josh to try> | none
```

Then `mendix-agentic:release-manager`. Update the plan's **Status**.
