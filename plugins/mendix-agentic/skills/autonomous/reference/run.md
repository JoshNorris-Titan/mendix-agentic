# Running a ticket with no person in the loop

A ticket runs through the starter's gates with **no person in the loop** except Josh's two
approvals, which he gives by pressing Approve on a review page: the plan (Gates 1–2), then the
mirror (Gate 3). `run.mjs` starts you for each phase and continues your session after each
approval; it, not you, waits for Josh. Each prompt names one phase. Do that phase, then end your
turn.

`<scripts>` below is this skill's `scripts/` folder (the skill's base directory plus `/scripts`).
Run every script from the workspace root: they find the workspace's settings from there
(`config.mjs`). The ticket is `work/tickets/<TICKET>.md`. `work/autonomous/` holds your manifests
and notes for the ticket.

## Rules that replace the starter's "ask Josh"

- **Never ask Josh anything, and never wait for him.** Where a starter skill says to ask, show or
  wait for Josh, decide yourself and record it, except for the two approvals: in Phase A in the
  plan's **Decision log**; after Phase A in `work/autonomous/<TICKET>-decisions.md` (see "The plan
  file is frozen" below).
- **No route means park, not a hand-off.** If a step can't be done with the tools here (the
  connection, `<scripts>`, the mirror's scripts), run
  `node <scripts>/park.mjs --step "<gate and step>" --why "<what's missing>" --evidence "<what you tried and what it said>"`
  and end your turn. Don't half-do it and don't work around a refusal from a hook or a script:
  a refusal is the mode doing its job.
- **Studio Pro:** it's open when your phase starts (the kickoff opens it). Don't open it any
  other way. If it stops answering, reopen it with `powershell -File <scripts>/close-app.ps1`
  then `powershell -File <scripts>/open-app.ps1`.
- **What you leave running ends with your phase.** When your session exits, everything it started
  and left running (the mirror's dev server, a running app) is stopped and listed in the run's
  record; Studio Pro, the review page server and hooks are kept. Nothing you start carries into the next
  phase, so start what a phase needs in that phase. A command you start in the background doesn't hold
  your session open: 10 s after your final result the session is ended and that command stopped, so
  finish what you need from it before you end your turn.
- **Git:** never run git commands that change anything in the checkout. The only commit is
  `node <scripts>/commit.mjs` in Phase C.
- **The plan file is frozen once Phase A ends.** Josh's approval is pinned to its exact text: any
  later edit, even to **Status**, voids it, and Gate 4 and the commit then refuse. Don't write to
  `work/plans/<TICKET>.md` after Phase A for any reason. Where a starter skill says to update the
  plan (its Status, its Decision log, a document added to its list), write it to
  `work/autonomous/<TICKET>-status.md` (status) or `work/autonomous/<TICKET>-decisions.md`
  (decisions and documents added during the build) instead, and hand that file to Gate 5's
  reviewers and Gate 7 along with the plan.
- **Error check:** `mx check` is the one to trust. `gate-result.mjs 6 green` and `commit.mjs` run
  it themselves, and it needs Studio Pro closed: `gate-result.mjs` does **not** close it, so close
  it yourself first (`powershell -File <scripts>/close-app.ps1`). `commit.mjs` closes it on its own.
- **Gate 5 must see the final files.** A Gate 5 or 6 result is pinned to the checkout's files, so
  any change after `gate-result.mjs 5 green` (a test written at Gate 6, a fix) makes it stale and
  the commit refuses. Write the new unit tests (none where the project sets `tests.unit: false`) during Gate 4, so Gate 5 reviews them and Gate 6
  only runs them. Show each one red there too (`gate-6-verify` step 5: break the flow, restart
  the app, run with `--expect-red`, put it back, restart, run clean), because breaking and restoring a flow rewrites its file; Gate 6
  then quotes those `SHOWN RED` lines. If Gate 6 still has to change something, have a fresh Gate 5 reviewer check that
  change, then record Gate 5 again, then Gate 6.
- **Studio Pro steps with no connection tool** (layouts, security, settings, Java actions,
  nanoflows, scheduled events, private values, converting a flow): use the model-service scripts
  in `reference/tools.md`, never a hand-off.

## A project with its own way of working

Some projects came to the starter with their own rules, their own mirror and their own gates. They
name them in a `workflow` block in `.claude/mendix-project.json`:

```json
"workflow": {
  "rules": ["main/CLAUDE.md", "ui/CLAUDE.md"],
  "mirror": "ui",
  "steps": { "plan": "Gate 1", "mirror": "Gate 2", "build": "Gate 3", "review": "Gate 4",
             "verify": "Gate 5", "summary": "Gate 6" }
}
```

`workflow.skip` (a list of `"plan"`, `"mirror"`) is read the same way in a run: `"mirror"` skips
Phase B (`run.mjs` goes straight from the plan approval to Phase C), as a plan that skips the mirror does. `"plan"` changes nothing in a run: Phase A's plan
file is what Josh approves on the review page, so a run always writes it. Every setting reaches the
run through `config.mjs`, which reads the suite's one settings reader (`lib/settings.mjs`).

`rules` are the project's rules files, `mirror` its mirror folder (relative to the workspace), and
`steps` say which of its own steps does each part of a run. Two optional fields: `tests`, the
project's own end-to-end test repo (a folder relative to the workspace), and `roleScreens`, `false`
when the project's own verify step never signs in to the local app as each role. And one in the
`autonomous` block: `runConfiguration`, the run configuration a run needs when the app has several
(`open-app.ps1` makes it the active one before it opens Studio Pro). With a `workflow` block:

- **Read every `rules` file before anything else.** Where a starter gate skill and the project's
  own step differ, the project's step wins: do the step named in `steps` in place of the starter
  skill each phase below names. This section and the rules above still win over both: never ask
  or wait, park instead of handing over, approvals only on the review page, the plan file frozen,
  and the gate scripts and `commit.mjs` as below.
- **What the run may do that the project's rules forbid.** Josh lifted three of a project's bans
  for hands-off runs only, through these routes only: saving the app (Studio Pro saves as the
  scripts close it), running it to test (`run-app.ps1`), and committing and pushing to
  `ticket/<TICKET>` (`commit.mjs`, never `main`). Everything else the project forbids stays
  forbidden, git included: still never run a git command yourself. A session Josh drives by hand
  keeps every one of the project's bans.
- **Phase A:** investigate as the project's `plan` step says, and put its Gate 1 wording under
  **What Josh approved at Gate 1**. The plan file still follows the starter's template: Josh's
  approval is pinned to it. **Mirror:** names the project's mirror.
- **Phase B:** do the project's `mirror` step in its mirror folder, in place of
  `mendix-agentic:gate-3-mirror`, up to the point where it would show Josh; the review page
  replaces that. Its shots go on the mirror page as below. Leave the mirror's changes where the
  step leaves them and don't run git there: when the mirror is its own git repo, the run started
  it on `ticket/<TICKET>` and `commit.mjs` commits and pushes it there after the app.
- **Phase C:** the project's `build` step in place of `gate-4-build`; its `review` step in place
  of `gate-5-review`, ended with `gate-result.mjs 5`; its `verify` step in place of
  `gate-6-verify`, ended with `gate-result.mjs 6`; its `summary` step in place of
  `gate-7-summary`, written to `work/summaries/<TICKET>.md` and posted nowhere (no
  ticket-system comment). `role-screens.mjs` signs in with the starter's one-account-per-role test
  accounts; a project without them checks its screens the way its own `verify` step says, and
  if that needs a person, parks. With `roleScreens: false`, don't run `role-screens.mjs` at all:
  the project's own checks of each role (its mirror, its reviews) stand, and the summary says
  the running app wasn't signed in to as each role. The app is still started for the unit tests.
- **Start the app once, whatever the verify step says.** Even a project with no unit tests (its
  rules may forbid them) gets one `run-app.ps1 -Action start` after the build, then `-Action stop`:
  Studio Pro finds some errors only when it deploys, and its own error check misses them. A start
  that fails is a red Gate 6. The summary lists the clicks for Josh to try where the project's
  rules ask for that.
- **What shows outside.** The plan's title (its `# <TICKET> — <title>` line) becomes the commit
  message on the app's server, and branch names are `ticket/<TICKET>`. Where the project's rules
  limit what outward-facing text may say (WebCoQuote: never the mirror, Claude or tooling), write
  the plan's title to those rules; with `outward.forbid` set, `commit.mjs` refuses a title that
  breaks them. A commit through Studio Pro (`commitVia: studio-pro`) carries
  only that title; one through git (`commitVia: git`) adds a line naming the starter, so such a
  project commits through Studio Pro.
- **A mirror with no remote** stays on this computer: `commit.mjs` commits it on `ticket/<TICKET>`
  and prints `kept on this computer`. That isn't a failed push; name the branch in the summary.
- **New end-to-end tests.** With a `tests` repo, the run gave the ticket its own working copy of
  it on `ticket/<TICKET>`, cut from the remote's main, at
  `.claude/state/autonomous/side/<TICKET>-tests` (the workspace's state folder). Write any new
  end-to-end tests the project's steps call for **there**, never in the `tests` folder itself
  (Josh's own edits live there), and don't run git: `commit.mjs` commits and pushes that branch
  after the app. **A project with `tests.newEndToEnd: false` allows no new spec**: fix a spec the
  change broke, but add no spec there; `commit.mjs` refuses a commit when the run added a spec file
  (`*.test.*` or `*.spec.*`; a fixture, a baseline or a moved spec isn't one).
  Behaviour no spec covers goes in the summary as a gap. Never open a pull request; the summary names the branch. Never run those tests
  against the local app unless the project's rules say a test may.
- **A push that didn't happen.** `commit.mjs` prints `NOT PUSHED` for a mirror or tests repo whose
  push failed (the app's commit is in by then). Don't retry or park over it: put the line in the
  summary, so Josh can push it.
- **The app's address.** A project with several run configurations on different ports runs on
  whichever Studio Pro has active; `run-app.ps1` prints the address that answered. Use that one
  for the screens and the tests, not a default.
- **Committing through Studio Pro.** When `autonomous.commitVia` is `studio-pro` (a project whose
  command-line commits break its deploys), `commit.mjs` presses Studio Pro's own Commit and Push,
  so Studio Pro must be open: after `gate-result.mjs 6`, open it again
  (`powershell -File <scripts>/open-app.ps1`), then `commit.mjs`. If Studio Pro asks to sign in
  to the version control server, the commit refuses and says so: park, since only Josh can sign
  in.

## Phase A — Gates 1 and 2: the plan

1. Read the ticket. Investigate read-only, as `mendix-agentic:gate-2-plan` says (the live model
   over the connection; security too when accounts, roles or access are involved).
2. Write `work/plans/<TICKET>.md` from the starter's plan template, as `gate-2-plan` says. Under
   **What Josh approved at Gate 1** put the Gate 1 summary: bug or feature, then what changes for
   the people using the app, in plain words with no technical terms (the `gate-1-understand` rules). Josh
   approves Gates 1 and 2 together on one page.
3. Decide Gate 3 now, because Josh approves it as part of the plan: if nothing a user sees
   changes, or the project leaves the mirror step out (`"mirror"` in `workflow.skip`), add a line on its own, `**Mirror:** skipped — <why, in plain words>`. Otherwise add
   `**Mirror:** <the pages and roles it will show>`.
4. For a risk-surface plan, run the `mendix-agentic:plan-critic` agent on the plan file and put
   its findings and your verdicts under **Review → Plan critique**, as `gate-2-plan` says.
5. Set **Status** to `Gate 2, awaiting approval on the review page`.
6. Write the plan page: a manifest `work/autonomous/<TICKET>-plan.json` with
   `{ "ticket": "<TICKET>", "title": "<title>" }`, then `node <scripts>/page.mjs plan <manifest>`.
   Don't change the plan after this: an edit voids the approval.
7. End your turn with one line: the plan page is written.

## Phase B — Gate 3: the mirror

1. `node <scripts>/gate.mjs 3` must say ok; if not, end your turn with its reason.
2. Do `mendix-agentic:gate-3-mirror` steps 1–4: sync, the before shots, the change in the mirror
   only, the checks until green.
3. Write the mirror page: a manifest `work/autonomous/<TICKET>-mirror.json` with `ticket`,
   `title`, `changed` (one plain paragraph), `pages` (`page`, `role`, `path` on the dev server,
   `before` and `after` screenshot files) and `cannotShow` (one line each, the `gate-3-mirror`
   step 5 list), then `node <scripts>/page.mjs mirror <manifest>`. The page shows each `path` as
   text, not a link: the dev server stops when this phase ends, so nothing serves the mirror
   during the approval wait, and the screenshots are what Josh approves.
4. Write `Gate 3, awaiting mirror approval` to `work/autonomous/<TICKET>-status.md`, and end
   your turn.

## Phase C — Gates 4 to 7: build, review, verify, commit, summary

1. `node <scripts>/gate.mjs 4` must say ok; if not, end your turn with its reason.
2. **Gate 4:** `mendix-agentic:gate-4-build`. Its "speak only when blocked" means park.
3. **Gate 5:** `mendix-agentic:gate-5-review` at the level Gate 4 picked from what was built and
   recorded in `work/autonomous/<TICKET>-decisions.md` (Josh isn't asked), fresh reviewer agents
   with the ticket file (`work/tickets/<TICKET>.md`), the base commit and the contract only. Fix what's real. The demo recording is optional here; if it can't run, say so in
   the summary. End the gate with `node <scripts>/gate-result.mjs 5 green`, or `red "<reason>"`
   and park.
4. **Gate 6:** `mendix-agentic:gate-6-verify`: the unit tests through the remote API (all of
   them, the new ones included), and each changed screen as each affected role with
   `node <scripts>/role-screens.mjs --ticket <TICKET> --roles <roles> --screen <name>:<control>,...`
   (the app must be running: `powershell -File <scripts>/run-app.ps1 -Action start`). No screen
   changed: say so, and still check home for each affected role. Then stop the app
   (`run-app.ps1 -Action stop`), close Studio Pro (`close-app.ps1`), and end with
   `node <scripts>/gate-result.mjs 6 green` (it runs the checks that stop a commit, lint and the
   project's `preCommit.checks`, then `mx check`), or `red "<reason>"` and park. A green that comes
   back red names what stopped it: fix it if it's the run's (a lint finding on what it built), then
   Gate 5 and 6 again; otherwise park.
5. **Commit:** `node <scripts>/commit.mjs`. It checks every gate, commits and pushes to
   `ticket/<TICKET>`. If it refuses, fix the cause if it's yours, or park. "Nothing to commit"
   means the build didn't land: park, never go on to Gate 7.
6. **Gate 7:** `mendix-agentic:gate-7-summary`, but nothing is posted and nothing waits for
   Josh: write the summary to `work/summaries/<TICKET>.md`, then a manifest
   `work/autonomous/<TICKET>-summary.json` with `ticket`, `title`, `summaryFile`, `recording` (the
   demo video, or null) and `commit` (`{ "repo": "<checkout path>", "sha": "<the pushed commit>" }`),
   and `node <scripts>/page.mjs summary <manifest>`. Keep the plan file: the approvals live in it.
7. Write `done, pushed to ticket/<TICKET>` to `work/autonomous/<TICKET>-status.md` and end your
   turn.
