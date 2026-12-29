# Running a ticket with no person in the loop

A ticket runs through the suite's seven roles with **no person in the loop** except Josh's one
approval, which he gives by pressing Approve on a review page: the plan page, which carries the Project Manager's
summary and the Solution Architect's plan. `run.mjs`
starts you for each phase and continues your session after the approval; it, not you, waits for
Josh. Each prompt names one phase. Do that phase, then end your turn. (There is no Phase B: it was
the mirror, retired on 2026-11-13.)

`<scripts>` below is this skill's `scripts/` folder (the skill's base directory plus `/scripts`).
Run every script from the workspace root: they find the workspace's settings from there
(`config.mjs`). The ticket is `work/tickets/<TICKET>.md`. `work/autonomous/` holds your manifests
and notes for the ticket.

## Rules that replace the roles' "ask Josh"

- **Never ask Josh anything, and never wait for him.** Where a role's skill says to ask, show or
  wait for Josh, decide yourself and record it, except for the approval: in Phase A in the
  plan's **Decision log**; after Phase A in `work/autonomous/<TICKET>-decisions.md` (see "The plan
  file is frozen" below).
- **No route means park, not a hand-off.** If a step can't be done with the tools here (the
  connection, `<scripts>`), run
  `node <scripts>/park.mjs --step "<role and step>" --why "<what's missing>" --evidence "<what you tried and what it said>"`
  and end your turn. Say "the plan" there, never its path: the approval hook refuses a command that names the plans folder. Don't half-do it and don't work around a refusal from a hook or a script:
  a refusal is the mode doing its job.
- **Your tools are the run's own list:** the connection (`mcp__mendix`), Bash, PowerShell, the file
  tools, WebSearch and the Code Reviewer's model-review workflow. Kickoff trusts the workspace in Claude Code
  first, so the project's own allow list usually applies as well. It doesn't when the project opts
  out (`trustWorkspace: false`) or kickoff couldn't trust the workspace, and the workspace was never
  trusted in Claude Code before. Then kickoff's output (not your session's log) shows a warning that
  the workspace's permissions.allow entries are being ignored; that is expected. A proof copy (the
  throwaway, a `*-proof` copy) opts out unless its settings set `trustWorkspace: true`. So a tool outside
  the list, such as WebFetch, can be refused. Treat that as any other refusal: do without it, or
  park if the step can't be done without it. The project's ask and deny rules and the hooks always
  apply. A known limit: kickoff trusts the workspace in the Claude Code config its own environment
  points at (`CLAUDE_CONFIG_DIR`'s `.claude.json`, else `~/.claude.json`). An interactive window it
  opens doesn't inherit kickoff's environment, so a window that runs under a different
  `CLAUDE_CONFIG_DIR` may not see that trust.
- **Studio Pro:** it's open when your phase starts (the kickoff opens it). Don't open it any
  other way. If it stops answering, reopen it with `powershell -File <scripts>/close-app.ps1`
  then `powershell -File <scripts>/open-app.ps1`. It can take over 5 minutes when a save is slow: give the command a time limit of 10 minutes.
  If it says Studio Pro is still open, park with its words. When every change times out though Studio Pro is open, look for
  `WebView2 process failed` in `%LOCALAPPDATA%\Mendix\log\<version>\log.txt`: only closing and opening it again helps (tested-limits.md).
- **What you leave running ends with your phase.** When your session exits, everything it started
  and left running (a dev server, a running app) is stopped and listed in the run's
  record; Studio Pro, the review page server and hooks are kept. Nothing you start carries into the next
  phase, so start what a phase needs in that phase. A command you start in the background doesn't hold
  your session open: 10 s after your final result the session is ended and that command stopped, so
  finish what you need from it before you end your turn.
- **Git:** never run git commands that change anything in the checkout. The only commit is
  `node <scripts>/commit.mjs` in Phase C.
- **Action files Studio Pro rewrote by itself.** Starting the app can make Studio Pro write the generated Java and
  JavaScript action files again (`javasource/*/actions/`, `javascriptsource/*/actions/`; Marketplace modules, mostly), with
  the hand-written code in them the same. `run-app.ps1` and `app-run.mjs` note what each start did, and `commit.mjs` goes
  by that: a file that was as committed, that a start changed only in the ways Studio Pro is known to by itself, and nobody has changed since, is left out, a copy kept, and
  named (`SET ASIDE <n> generated file(s)`). Nothing has to be decided about them: never park, ask or review over them, and never put them back
  yourself: Studio Pro's next start would fail ("Compilation of Java actions failed"). So start the app only with those
  two scripts, let the start end by itself (give the command at least 10 minutes; one that is killed isn't on record), and
  don't edit an action file while it runs.
  Every other changed or new action file is committed whole, and a `note:` names it with the reason; that is no fault in the
  ticket's own new actions. A file a start removed (its action was renamed, moved or deleted, say) stays removed, and is named too.
  A start drops what somebody wrote outside the `USER CODE` and `EXTRA CODE` marks (a constant, a default value). In a file that
  is committed whole that text would be gone for good, so it is named, with where the file is kept as it was: `LOST OUTSIDE THE
  MARKS`. A file is named there also when the start left it just as the last commit has it, and git shows no change in it. Run
  `node <scripts>/set-aside.mjs` after the start at QA and again before the commit; for each such line, look whether the action needs
  it, and if so write it between the marks, where Studio Pro keeps it (then the review and QA again). `NOT IN THE STARTED APP`
  is about the files left out: the commit still has that text, the app you tested didn't, so check that nothing depends on it.
  Files that a start in a session Josh drove had rewritten don't stop a new ticket or a merge: `start.mjs` and `merge.mjs` put them back
  (or, with Studio Pro open, `start.mjs` leaves them and the ticket's commit leaves them out; on MPR v1, where no commit can, it asks you to close
  Studio Pro first) and name them. That is only for files with nothing staged, in which nothing changed but what Studio Pro is known to
  change by itself. Any other change still stops both. The copies such sessions leave (`session-starts/` and
  `session-set-aside/` in `.claude/state/autonomous/`) are removed 90 days after they were last kept, and so are such old
  entries of the session's record; never one a ticket that isn't finished may need (parked, stopped or abandoned ones count, whatever
  their age) or one of a file with an uncommitted change. A `note:` after a start names a damaged file that keeps them all.
- **The plan file is frozen once Phase A ends.** The approval is pinned to its exact text: any
  later edit, even to **Status**, voids it, and the build and the commit then refuse. Don't write to
  `work/plans/<TICKET>.md` after Phase A for any reason. Where a role's skill says to update the
  plan (its Status, its Decision log, a document added to its list), write it to
  `work/autonomous/<TICKET>-status.md` (status) or `work/autonomous/<TICKET>-decisions.md`
  (decisions and documents added during the build) instead, and hand that file to the reviewers and the Release Manager along with the plan.
- **Error check:** `mx check` is the one to trust. `gate-result.mjs qa-tester green` and `commit.mjs` run
  it themselves, and it needs Studio Pro closed: `gate-result.mjs` does **not** close it, so close
  it yourself first (`powershell -File <scripts>/close-app.ps1`). `commit.mjs` closes it on its own.
  Either can take over 5 minutes when a save is slow: give the command a time limit of 10 minutes.
  Every script that runs `mx.exe` (`gate-result.mjs`, `commit.mjs`, `merge.mjs`, `restructure.mjs`,
  `set-run-config.mjs`, `run-app.ps1`) runs the one in the project's Studio Pro install folder, or
  the one the `MENDIX_MX` environment variable names when it is set: a full path, or a bare name
  on PATH. One that can't run is said plainly: a red QA result, a refused commit.
- **The Code Reviewer must see the final files.** A review or QA result is pinned to the checkout's files, so
  any change after `gate-result.mjs code-reviewer green` (a test written at QA, a fix) makes it stale and
  the commit refuses. Write the new unit tests (none where the project sets `tests.unit: false`) during the build, so the Code Reviewer sees them and QA
  only runs them. Show each one red there too (`qa-tester` step 5: break the flow, restart
  the app, run with `--expect-red`, put it back, restart, run clean), because breaking and restoring a flow rewrites its file; QA
  then quotes those `SHOWN RED` lines. If QA still has to change something, have a fresh reviewer check that
  change, then record the review again, then QA. With Studio Pro open, `gate-result.mjs code-reviewer green` first runs
  `save-app.ps1 -ForCommit` (Studio Pro's Commit window opens and is cancelled), so that a later start, close or commit has
  nothing left to save, which would change the app's file. **Give that command a time limit of 300 s** (never under 240): stopped half
  way it can leave the Commit window open. It comes back red when that save wrote a file besides the `.mpr`, or changed something only the `.mpr` holds, such as the folder a document is in ("saved only now, not
  reviewed"): have a fresh reviewer check the files it names, then record the result again. (Studio Pro adds
  ignore lines to `.gitignore` as its Commit window opens. They are cut off again when the file ignored `*.mpr.lock` and
  `*.mpr.bak` before and nothing else was added; when it is named all the same, they can be Studio Pro's own. A commit through
  Studio Pro's window adds them again and takes them along: name them in the summary. When that commit is refused, they go again
  once it is certain that no commit is coming; the refusal says so when they stay.) It is also red when a window it opened is
  still open: close it with Cancel, never Commit, and run the same command again. When the save couldn't be made, the result is
  green with a note: carry on, and if `commit.mjs` then says the review passed on other files, record the review and QA again.
- **Studio Pro steps with no connection tool** (layouts, security, settings, Java actions,
  nanoflows (11.18 has one), scheduled events, private values, converting a flow): use the model-service scripts
  in `reference/tools.md`, never a hand-off.

## A project with its own rules

Some projects came to the suite with their own rules (Titan Time, WebCoQuote). A run follows the
suite's seven roles in every project: a project no longer names its own steps or a mirror
(`workflow.steps`, `workflow.mirror` and the `mirror` block were retired, and
`config.mjs` refuses a run while the settings file still has them; the workspace doctor lists
them). What a project still sets in its `workflow` block:

```json
"workflow": {
  "rules": ["main/CLAUDE.md"],
  "tests": "tests",
  "roleScreens": false
}
```

`rules` are the project's rules files; `tests`, the project's own end-to-end test repo (a folder
relative to the workspace); `roleScreens`, `false` when the project never signs in to the local
app as each role. `workflow.skip` (only `"plan"`) changes nothing in a run: Phase A's plan file is
what Josh approves on the review page, so a run always writes it and waits for that approval. And
one in the `autonomous` block: `runConfiguration`, the run configuration a run needs when the app
has several (`open-app.ps1` makes it the active one before it opens Studio Pro). Every setting
reaches the run through `config.mjs`, which reads the suite's one settings reader
(`lib/settings.mjs`).

- **Read every `rules` file before anything else.** Where a role's skill and the project's rules
  differ, the project's rule wins (core.md, "Which rules win"). This section and the rules above
  still win over both: never ask or wait, park instead of handing over, the approval only on the
  review page, the plan file frozen, and the result scripts and `commit.mjs` as below.
- **What the run may do that the project's rules forbid.** Josh lifted three of a project's bans
  for hands-off runs only, through these routes only: saving the app (Studio Pro saves as the
  scripts close it), running it to test (`run-app.ps1`), and committing and pushing to
  `ticket/<TICKET>` (`commit.mjs`, never `main`). Everything else the project forbids stays
  forbidden, git included: still never run a git command yourself. A session Josh drives by hand
  keeps every one of the project's bans.
- **Phase C:** the summary is written to `work/summaries/<TICKET>.md` and posted nowhere (no
  ticket-system comment). `role-screens.mjs` signs in with the starter's one-account-per-role test
  accounts; a project without them checks its screens the way its own rules say, and if that needs
  a person, parks. With `roleScreens: false`, don't run `role-screens.mjs` at all: the project's
  own checks of each role (its reviews) stand, and the summary says the running app wasn't signed
  in to as each role. The app is still started for the unit tests.
- **Start the app once, whatever the project's rules say.** Even a project with no unit tests (its
  rules may forbid them) gets one `run-app.ps1 -Action start` after the build, then `-Action stop`:
  Studio Pro finds some errors only when it deploys, and its own error check misses them. That
  start is QA's whole-app error check (`qa-tester` step 1), done once at QA. A start
  that fails is a red QA result. The summary lists the clicks for Josh to try where the project's
  rules ask for that.
- **A Windows question on the screen.** `BLOCKED-BY-PROMPT` from any script means Windows is asking
  something ("Do you want to allow public and private networks to access this app?") and Studio Pro
  can't be brought to the front until it is answered. The line says what had been done, where the
  script knows; otherwise look before repeating a step of several parts. When the line gives a command
  (`allow-windows-prompt.ps1`: the question is about Java or Node), run it once, then carry on with the
  step. A `note:` about a question after `started:` means the app is up: run the command, don't start again. When it gives none, or that command fails, park with the line as the reason: don't press,
  close or work round the question, and don't keep retrying. Never close another project's app or
  Studio Pro over it.
- **What the unit tests cost.** A logic change's QA needs a clean unit-test run after the review
  (`gate-result.mjs`), and the tests run against a running app built from the change: they use
  that same start, so a run never starts the app twice for them, but a fix made after they ran
  means another stop, start and test run. A start is one `run-app.ps1 -Action start`: from
  Run until the app answers, Studio Pro builds the deployment and the runtime starts (its
  database sync and start-up flows, the Unit Testing module's among them). Measured in earlier
  runs (evidence in the mendix-agentic repository's `planning/reviews/`): 40 s (a Titan Time copy,
  11.12.2; `spb-030-evidence/README.md`), 43 s and 115 s (Ameristar Orion X, 11.15.0;
  `spb-076-evidence/summary-AOX-1176.md`, `spb-086-evidence/AOX-1186-20261209-225627.jsonl`). The test run itself took 6 to 23 s
  (`run-unit-tests.mjs`'s `COMPLETED in` lines in that AOX-1186 log and
  `spb-082-evidence/setup-proof.txt`). So allow one to two minutes a start, plus the tests.
- **What shows outside.** The plan's title (its `# <TICKET> — <title>` line) becomes the commit
  message on the app's server, and branch names are `ticket/<TICKET>`. Where the project's rules
  limit what outward-facing text may say (WebCoQuote: never Claude or tooling), write
  the plan's title to those rules; with `outward.forbid` set, `commit.mjs` refuses a title that
  breaks them. A commit through Studio Pro (`commitVia: studio-pro`) carries
  only that title; one through git (`commitVia: git`) adds a line naming the starter, so such a
  project commits through Studio Pro.
- **New end-to-end tests.** With a `tests` repo, the run gave the ticket its own working copy of
  it on `ticket/<TICKET>`, cut from the remote's main, at
  `.claude/state/autonomous/side/<TICKET>-tests` (the workspace's state folder). Write any new
  end-to-end tests the project's rules call for **there**, never in the `tests` folder itself
  (Josh's own edits live there), and don't run git: `commit.mjs` commits and pushes that branch
  after the app. **A project with `tests.newEndToEnd: false` allows no new spec**: fix a spec the
  change broke, but add no spec there; `commit.mjs` refuses a commit when the run added a spec file
  (`*.test.*` or `*.spec.*`; a fixture, a reference picture or a moved spec isn't one).
  Behaviour no spec covers goes in the summary as a gap. Never open a pull request; the summary names the branch. Never run those tests
  against the local app unless the project's rules say a test may.
- **A push that didn't happen.** `commit.mjs` prints `NOT PUSHED` for a tests repo whose
  push failed (the app's commit is in by then). Don't retry or park over it: put the line in the
  summary, so Josh can push it.
- **The app's address.** A project with several run configurations on different ports runs on
  whichever Studio Pro has active; `run-app.ps1` prints the address that answered. Use that one
  for the screens and the tests, not a default.
- **Committing through Studio Pro.** When `autonomous.commitVia` is `studio-pro` (a project whose
  command-line commits break its deploys), `commit.mjs` presses Studio Pro's own Commit and Push,
  so Studio Pro must be open: after `gate-result.mjs qa-tester`, open it again
  (`powershell -File <scripts>/open-app.ps1`), then `commit.mjs`. Where it goes through Studio Pro's Commit window (every version before 11.15.0), if Studio Pro
  asks "The project contains errors. Do you still want to commit?", the commit answers No and refuses
  ("ERRORS: the app has errors"; SPB-050): fix them and commit again. (The commit over the connection, 11.15.0 to 11.18.0, asks
  nothing: there `commit.mjs`'s own `mx check` just before it is what stops an app with errors.) If Studio Pro asks to sign in
  to the version control server, the commit refuses and says so: park, since only Josh can sign
  in. On 11.15.0 to 11.18.0 a box that is already showing is caught before anything is sent ("answer Studio
  Pro's sign-in box first"); a box the commit itself raises (the first commit or fetch for this
  Windows user) can't be seen beforehand: it is cancelled within seconds and the answer names it. A commit
  that times out all the same may still land, so never commit again. There any push that fails after
  Studio Pro's commit (timed out, held by the box, or refused outright) refuses the same way:
  "Never commit again; park". An outright refused push may be tried once more by running `commit.mjs` again (Phase C, step 5). A refusal after generated files were put back: close Studio Pro and open it again before
  the app is started, or that start fails.

## Phase A — Project Manager and Solution Architect: the plan

1. Read the ticket. Investigate read-only, as `mendix-agentic:solution-architect` says (the live model
   over the connection; security too when accounts, roles or access are involved).
2. Write `work/plans/<TICKET>.md` from the suite's plan template, as `solution-architect` says. Under
   **Summary and acceptance criteria** put the summary: bug or feature, then what changes for the people using the
   app, in plain words with no technical terms, and the acceptance criteria (both by the
   `project-manager` rules). The summary, criteria and plan are up for approval together on one page. A run
   makes no Project Manager's or Designer's page: where the change
   alters what a user sees, say what the changed part will look like under **Requirements**.
3. For a risk-surface plan, run the `mendix-agentic:plan-critic` agent on the plan file and put
   its findings and your verdicts under **Review → Plan critique**, as `solution-architect` says.
4. Set **Status** to `plan, awaiting approval`, and nothing longer: the approval hook refuses a plan that says where it is approved,
   since only the review page writes that.
5. Write the plan page: a manifest `work/autonomous/<TICKET>-plan.json` with
   `{ "ticket": "<TICKET>", "title": "<title>" }`, then `node <scripts>/page.mjs plan <manifest>`.
   Don't change the plan after this: an edit voids the approval.
6. End your turn with one line: the plan page is written.

## Phase C — Developer to Release Manager: build, review, prove, commit, summary

1. `node <scripts>/gate.mjs developer` must say ok; if not, end your turn with its reason.
2. **Developer:** `mendix-agentic:developer`. Its "speak only when blocked" means park.
3. **Code Reviewer:** `mendix-agentic:code-reviewer` at the level picked at the end of the build, from what was built and
   recorded in `work/autonomous/<TICKET>-decisions.md` (Josh isn't asked), fresh reviewer agents
   with the ticket file (`work/tickets/<TICKET>.md`), the base commit and the contract only. Fix what's real. End the review with `node <scripts>/gate-result.mjs code-reviewer green`, or `red "<reason>"`
   and park.
4. **QA Tester:** `mendix-agentic:qa-tester`: a result against each acceptance criterion
   (NOT MET: fix it, then the review and QA again, otherwise `gate-result.mjs qa-tester red` and park; NOT CHECKED: name it
   in the summary with the clicks for Josh); the demo
   recording is optional here (if it can't run, say so in the summary); the unit tests through the remote API (all of
   them, the new ones included), and each changed screen as each affected role with
   `node <scripts>/role-screens.mjs --ticket <TICKET> --roles <roles> --screen <name>:<control>,...`
   (the app must be running: the one `powershell -File <scripts>/run-app.ps1 -Action start` of
   `qa-tester` step 1, its error check; don't start it again). No screen
   changed: say so, and still check home for each affected role. A change to the theme's styling
   also lists every screen it can reach and, where the project allows running the app, pictures
   them before and after (`qa-tester`, *Styling reach*). Then stop the app
   (`run-app.ps1 -Action stop`), close Studio Pro (`close-app.ps1`, with a time limit of 10 minutes), and end with
   `node <scripts>/gate-result.mjs qa-tester green` (it runs the checks that stop a commit, lint and the
   project's `preCommit.checks`, then `mx check`), or `red "<reason>"` and park. A green that comes
   back red names what stopped it: fix it if it's the run's (a lint finding on what it built), then
   the review and QA again; otherwise park. **No clean unit-test run since the review** makes a green come
   back red when the change has logic (`qa-tester` step 2, `rules/logic-or-wording.md`): no
   run, one that couldn't start or complete (no password, no remote API, the app failing; exit 2),
   a test that failed or didn't run (exit 1), or no tests shown to have run. A failure this run's
   change caused is fixed, then the review and QA again; otherwise park. Exit 3 (which tests ran
   unproven) passes, noted, when the module counted at least one test. A change with no logic
   (wording or styling only, every recorded tier cosmetic: the plan's and the decisions file's,
   which must hold the Developer's `**Tier:**` line and name no logic or risk tier anywhere) ends with
   `gate-result.mjs qa-tester green --no-logic "<why>"`, and the summary says the unit tests weren't run
   clean and why.
5. **Commit:** `node <scripts>/commit.mjs`, with a time limit of 10 minutes (it closes Studio Pro). It checks every result, commits and pushes to
   `ticket/<TICKET>`. If it refuses, fix the cause if it's yours, or park. "Nothing to commit"
   means the build didn't land: park, never go on to the summary. Copy its `SET ASIDE` lines (the count, the names, where
   the copies are), its `LOST OUTSIDE THE MARKS` and `NOT IN THE STARTED APP` lines and its `note:` lines about action files into the summary.
   A refusal that says the commit was made but isn't known to be on the remote: run `commit.mjs` once more. It pushes that
   commit, makes no other, and prints the same lines again. If that fails too, park: `park.mjs` keeps the commit under a name of its
   own and says how to get it back. It also keeps copies of every changed file it takes away and says where. A refusal
   that says files were put back needs nothing undone: fix the cause and run `commit.mjs` again, which names all of them
   again. If Studio Pro was open (`commitVia: studio-pro`), close it and open it again before anything starts the app.
6. **Release Manager:** `mendix-agentic:release-manager`, but nothing is posted and nothing waits for
   Josh: write the summary to `work/summaries/<TICKET>.md` (the plan was approved on the review page, which has no sign-in, so who
   pressed Approve isn't known: never write that Josh or anyone else did), then a manifest
   `work/autonomous/<TICKET>-summary.json` with `ticket`, `title`, `summaryFile`, `recording` (the
   demo video, or null) and `commit` (`{ "repo": "<checkout path>", "sha": "<the pushed commit>" }`),
   and `node <scripts>/page.mjs summary <manifest>`. Keep the plan file: the approval lives in it.
7. Write `done, pushed to ticket/<TICKET>` to `work/autonomous/<TICKET>-status.md` and end your
   turn.
