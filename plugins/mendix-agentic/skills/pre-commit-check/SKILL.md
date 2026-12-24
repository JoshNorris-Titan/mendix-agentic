---
name: pre-commit-check
description: The sweep before a change is committed in a mendix-agentic app — establishes the change set from the live model or the saved model on disk (Studio Pro 11.12 too), runs lint and the project's own checks that stop a commit, finds which unit tests the change broke, left stale or never covered (and which tests are blind), which docs and model Documentation it made wrong, and whether a secret slipped into the model; then writes the missing and broken tests without asking, and the doc fixes Josh picks. Use at QA after the review's fixes, or when Josh says "pre-commit", "I'm about to commit", "ready to commit", "check before I commit", "is this ready", or asks which tests or docs a change needs.
---

# Pre-commit check

The last sweep before the change is committed (through the `version-control` skill, or by Josh in
Studio Pro). Two questions about the work about to land,
then close the gaps:

1. **Which unit tests does this change invalidate, and which does it lack?**
2. **Which documents does it make wrong?**

Whether the change is *correct* is the Code Reviewer's question; the reviewer has already answered it.
Every model fact comes from the live model over the Studio Pro connection, or from the saved model
on disk (`scripts/change-set.mjs`); mxcli only where the project turns lint on.

**The project's settings change the sweep** (`node "${CLAUDE_PLUGIN_ROOT}/lib/settings.mjs" tests`,
`... lint.enabled`, `... preCommit`):

- **`tests.unit: false`**: the project has no unit tests. Skip A and D: report
  `A. UNIT TESTS none (this project has no unit tests)` and `D. TESTS WRITTEN none (by the
  project's choice)`, never write, propose or run one, never propose installing the Unit Testing
  module. In their place, list the specific clicks Josh should try in the running app to prove the
  new behaviour.
- **`tests.unitFolder`**: where unit tests sit (`"<Module>/<folder path>"`). Unset on a project
  that isn't starter-style: before writing the first test, propose the module and folder to Josh
  (a hands-off run parks) unless the project's existing `UT_` tests already show where they go.
- **`tests.newEndToEnd: false`**: fix an end-to-end spec this change broke, but never add one
  unless Josh asks for it by name. A behaviour no spec covers is reported as a gap, not filled.
- **`lint.enabled`** and **`preCommit.checks`**: step L runs them, and a failure is a blocker.

| | Step | Writes? | Detail |
|---|---|---|---|
| **0** | Establish the change set | no | `reference/change-set-and-tests.md` |
| **L** | Lint and the project's own checks | no | below |
| **A** | Tests the change invalidated or lacks | no | `reference/change-set-and-tests.md` |
| **B** | Docs and Documentation the change made wrong | no | `reference/docs-and-secrets.md` |
| **S** | Secrets in constants, configurations, docs | no | `reference/docs-and-secrets.md` |
| **K** | Commits on the ticket's branch missing the ticket key | no | below |
| **D** | Write the missing and broken tests | **yes, without asking** | `reference/closing-gaps.md` |
| **E** | Write the doc fixes | **yes, only what Josh picks** | `reference/closing-gaps.md` |

**Find everything (0, L, A, B, S, K) before building anything (D, E).** Run D and E after the review's
fixes are in; a test written for logic the review is about to change is wasted.

## Rules

- **This check never commits.** On 11.12.5 to 11.12.9 and 11.15.0 to 11.18.0 the change is already saved. Once the check is clean,
  the commit and push go through the `version-control` skill (`vc.mjs`, no ask needed; a hands-off run:
  `commit.mjs`), never plain `git add`, `commit` or `push` on the checkout by hand.
- **Where writes aren't known to save themselves (11.12.2 to 11.12.4, 11.13.0, 11.14.0, and any version the suite isn't proven on), the checks
  that read disk need a save first.** A change made over the connection may stay in Studio Pro until then. Save it
  yourself before step 0's disk read and step L (`save-app.ps1`, `reference/change-set-and-tests.md`), never asking
  Josh; if the save can't be confirmed, report each of them as **NOT RUN: waiting for a save**, never
  as clean.
- **Checks A, B and S never write.** They name the test, document or setting, and the edit it
  needs. A **blocker** is said plainly: the commit should not go out until it is resolved.
- **D writes without asking; E writes only what Josh picks.** A doc gap he declines is a
  finding, not a failure.
- **Evidence, not claims.** Every check says which channel it used (live model, git, a script)
  and shows what came back. "No tests affected" is a finding only if the sweep ran.
- **No changelog.** Summarising the change is the Release Manager's job.
- **No test that cannot fail, no doc that states nothing.** Declining a gap with a reason is a
  valid outcome; a green shell or a paragraph restating names is not.
- **No loosening an assertion to make a test pass.** A test that broke because the change is
  wrong goes back to Josh.

## L. Lint and the project's own checks

One script runs what stops a commit, in order: lint when `lint.enabled`, then each of the project's
`preCommit.checks`. It reads the saved model, so where writes don't save themselves it needs the save first.

```
node "${CLAUDE_PLUGIN_ROOT}/skills/pre-commit-check/scripts/project-checks.mjs" [--base <commit>]
```

`--base` is what the change is measured from: `HEAD` (the default) for uncommitted work, or the
commit the ticket's branch started from when earlier commits on it are part of the change. Quote
its `FINDING`, `FAIL` and `RESULT` lines.

- **Lint stops the commit only on what the change brought**: a finding on an element the change
  touched, not accepted in the lint register, and not there at the base (the script lints the base
  too and leaves out what was already there). Fix each one, or accept it in the register with its
  reason (`lint-toolkit` → the register). Findings already there, or elsewhere in the app, are
  counted and noted, not blockers.
- **A lint that couldn't see is not clean**: `CAN'T TRUST` (a fast-mode catalog, no result, a
  register row missing its reason) and `NOT RUN` (no mxcli) are blockers until it runs properly.
- **A finding with no element** (mxcli prints no `at` line) can't be placed, so it counts as on the
  change. **A `lint` or `preCommit` setting written wrongly** (`SETTINGS` line) stops the commit too,
  rather than quietly switching the checks off.
- **Each project check** that fails (`FAIL`, with the end of its output) is a blocker. Every check
  runs even after one fails, so Josh sees all of them at once.
- Exit 0: nothing here stops the commit. Exit 1: something does. A hands-off run's QA green runs
  the same script and records red (so the run parks) when it exits 1.

## K. Ticket key in commit messages

A later summary finds a ticket's changes by searching history for its key. When there is a
ticket, check the commits already on its branch. The script checks the branch the checkout is
on: if that isn't the ticket's branch, report "can't tell" rather than run it. It measures from
where the branch left `main` (or `master`); a branch cut from another branch needs
`--base <that branch>`.

```
node "${CLAUDE_PLUGIN_ROOT}/skills/pre-commit-check/scripts/commit-keys.mjs" --checkout <checkout> --key <KEY>
```

Quote its `COMMIT KEYS` line. Exit 1 lists each commit missing the key: a **warning** to Josh
(name the commits; rewording pushed history is his call, never Claude's), not a blocker. Exit 2
(on the base branch itself, no base found) is reported as "can't tell", with the reason. Then hand
him the message for the commit he is about to make, key first, in the Release Manager's shape (one message:
if the Release Manager has already given it, point at that one).

## Running the tests

Not on a project with `tests.unit: false`. The app must be running with the change in it (once it is saved, a run picks it up):
`execute_handler` → `mendix_app` where `allowRunApp` allows, then

```
node "${CLAUDE_PLUGIN_ROOT}/skills/studio-pro-authoring/scripts/run-unit-tests.mjs" --mcp-port <port> --expect <new tests>
```

Quote its `TESTS`, `FAILED`, `DID NOT RUN` and `NOT DISCOVERED` lines. It looks for the tests in
`tests.unitFolder` (the starter's `Core/995. Unit Tests` when unset). Never use the remote
API's `tests` count as evidence of discovery. If the Unit Testing module is not installed yet,
report **NOT RUN: no Unit Testing module** and say which tests would have been affected anyway.

## Output

One report in the shape in `reference/closing-gaps.md` → *Report*: change set, A, B, S, K, the
doc gaps for Josh to pick, tests written, docs written, then the bottom line (blockers, should
fix, noted, state). Plain language; no raw payloads.
