# Changelog

## 3.2.1 (2026-12-29)

**What a project must do:** nothing; the starter only sets up new apps. **Needs mendix-agentic 3.9.0** (the dependency is now `^3.9.0`).

**A new app's environments page** says that Josh's own request is enough for a change in the Mendix Portal, with no code to type (SPB-298), and that `cloud-backups` handles backups.

## 3.2.0 (2026-12-28)

**What a project must do:** nothing; the starter only sets up new apps. **Needs mendix-agentic 3.8.0** (the dependency is now `^3.8.0`).

**Claude makes the starter's Java actions (SPB-316):** where the Studio Pro connection can compile Java (11.16.0 and later), Claude makes, codes and compiles the starter's three Java actions itself, before Josh's first sitting, which no longer lists them. If one is refused, only that one goes to Josh. On older versions his steps A4 to A6 are unchanged. Tried on 11.16.0, 11.17.1 and a new app on 11.18.0, step by step; a whole new-app setup hasn't run this way yet.

**Two new first unit tests** prove the root address and the object key actions. They haven't run in an app yet.

**Fixed:** on a connection without `execute_handler`, the setup steps for the Java files name the script that can start the app there.

## 3.1.2 (2026-12-25)

**What a project must do:** nothing by hand. **Needs mendix-agentic 3.6.0** (the dependency is now `^3.6.0`), which the upgrade brings.

**Changed (SPB-303):** when setup has to restart Studio Pro, its save question is answered Save, and one that still answers is left open and named. A restart takes up to about 48 minutes at worst (52 with the model service).

**Changed (SPB-262):** the setup steps go by what the Studio Pro connection takes, not by 11.12 or 11.15, so they hold on every version the suite supports. The whole-app error check has the form for 11.17.0 and later too. Whether a migration's batch range can be set, and how an access rule is removed, come from the suite's own answer for the project's version.

**Fixed:** installing the Unit Testing module goes by whether the connection has the install tool, not by the Studio Pro version.

## 3.1.1 (2026-12-23)

**What a project must do:** nothing; the starter only sets up new apps. **Needs mendix-agentic 3.5.0** (the dependency is now `^3.5.0`).

**The environments page points to the skills that change the Portal (SPB-290):** `cloud-environment`, `cloud-deploy` and `portal-project`. It says which changes need Josh's typed yes and which stay his in the Portal.
The scaffold's text on git commands that throw work away matches the suite's typed yes (SPB-281).

## 3.1.0 (2026-12-23)

**What a project must do:** nothing; the starter only sets up new apps. **Needs mendix-agentic 3.4.0** (the dependency is now `^3.4.0`).

**Claude can make the Mendix project (SPB-269):** say `make the project` in the kickoff, with `free environment` for one. Off by default. It runs in the background. Josh still opens it in Studio Pro.

## 3.0.1 (2026-12-22)

**What a project must do:** nothing; the starter only sets up new apps. **Needs mendix-agentic 3.1.0** (the dependency is now `^3.1.0`).

**The environments step uses Josh's one saved Mendix token (SPB-265)**, through the suite's `portal-access`, instead of asking for a
separate read-only one in a Windows setting.

## 3.0.0 (2026-12-22)

**What a project must do:** nothing; the starter only sets up new apps. **Needs mendix-agentic 3.0.0** (the dependency is now `^3.0.0`).

**New apps use the role names (SPB-249):** the setup steps and the files a new app starts with name the Project Manager, UI/UX Designer,
Solution Architect, Developer, Code Reviewer, QA Tester and Release Manager instead of Gates 1 to 6. The number follows the suite's.

## 2.3.7 (2026-12-21)

**What a project must do:** nothing; the starter only sets up new apps. **Needs mendix-agentic 2.41.0** (the
dependency is now `^2.41.0`): an older suite has no `mx-check.mjs`. With an older suite, `suite.mjs` answers `REFUSED`
and setup falls back to the document sweep.

**On 11.12.x setup's whole-app error check is `mx check` (SPB-075).** These run the suite's `mx-check.mjs` through
`suite.mjs` instead of naming every document over the connection: Sitting B3 and B4 (including scaffold-security's
B3 row, which names CE0066), the final pass, scaffold-model-structure check 7, scaffold-verification check 2, and the
Unit Testing module step 6. The fallback sweep's note that scheduled events are checked by `mx check` and `jobs.mjs`
is gone, since `mx check` is now the main route.
- It flags B3 by CE0066 (Update security) and B4 by CE0463 (Update all widgets).
- `CLEAN` means the saved model is clean; Josh's Sitting B work must be saved first.
- `NOT SAVED` (11.12.2) is cleared by a confirmed save; when Save All is greyed out, the run passes `--saved-confirmed`.
- The old sweep is used only when the script can't run or can't confirm a save, including when `suite.mjs` answers
  `REFUSED` with an older suite.

## 2.3.6 (2026-12-18)

**What a project must do:** nothing; the starter only sets up new apps. **Needs mendix-agentic 2.39.0** (the
dependency is now `^2.39.0`): an older suite doesn't know `setup-approval.mjs begin`. A setup already under way on starter 2.3.5 that resumes more than 3 days after its
approval ran out needs `begin`; see mendix-agentic 2.39.0's "What a project must do".

**scaffold-workspace marks the setup as under way (SPB-132).** Step 5.4 runs `setup-approval.mjs begin` right after
`setup.mjs`, while the workspace is minutes old, so the suite knows this workspace's setup is under way; a check 3 that
waited days for the checkout still counts. Check 3, resumes and the final pass run `start` alone, and `end` removes the
mark. new-mendix-project's resume step says what to do when `start` refuses: record it, park the items that need
setup's approval, go on, and in the final report tell Josh to run the printed `begin --josh` line in a terminal of his
own; the next resume's `start` then succeeds.

## 2.3.5 (2026-12-18)

**What a project must do:** nothing. **`scaffold-model-structure` and `scaffold-workspace` quote the suite's longer
worst case for a restart (SPB-227):** mendix-agentic 2.38.0 waits up to 10 minutes for Studio Pro to open the app, so a
restart can take at worst about 46 minutes, 50 with the model service (was 36 / 40). With an older suite the old figures apply.

## 2.3.4 (2026-12-18)

**What a project must do:** nothing. **The final pass quotes revive's new "couldn't close" message (SPB-212):**
mendix-agentic 2.37.0 says to answer Studio Pro's save prompt (Discard closes it; with no prompt showing, close it by
hand) instead of "save and close it". The new-mendix-project manual steps quote it word for word, and the SPB-139 test
checks them and the planning notes against it. With an older suite, the message shown is the old wording; the steps
are the same.

## 2.3.3 (2026-12-18)

**What a project must do:** nothing. **The final pass says what to do when `revive.mjs --no-force` can't close Studio
Pro (SPB-139),** and quotes revive's message exactly: usually Studio Pro's save prompt is showing; Discard closed it by
itself (proven on 11.12.6), Save is expected to but wasn't tried, Cancel leaves it open; with no prompt showing, Josh
finishes and closes it himself; then the final pass runs `--no-force` again and hands it back if Studio Pro is still
open. A starter test checks the wording against revive's message. 2.3.2's note was reworded after its release: it applies with mendix-agentic
2.35.0 or later.

## 2.3.2 (2026-12-17)

**What a project must do:** nothing. **scaffold-workspace's note on ports "in use" now counts every workspace listed on
the machine** when the suite is mendix-agentic 2.35.0 or later (SPB-140), not only the ones beside the new workspace.

## 2.3.1 (2026-12-11)

**What a project must do:** nothing. **scaffold-core-module's `migrations.md` no longer says to set a retrieve's range
when you create it on 11.12.2** (SPB-134 found 11.12.2's connection drops it). It now says to build without the
range and set it in Studio Pro; on 11.12.6 and 11.15 mf-build sets it.

## 2.3.0 (2026-12-11)

**Needs mendix-agentic 2.28.0** (the dependency is now `^2.28.0`). Setup now runs the suite's
`setup-approval.mjs`, which older suites don't have (`suite.mjs` refuses a script that isn't there), and
`revive.mjs --model-service`/`--no-force`, which older suites ignore (an older suite would force-stop Studio Pro in the final pass). **What a project must do:** nothing; the starter
only sets up new apps. A setup already under way doesn't get the model service on resume unless `setup.mjs` is run first (its
workspace step has already passed); without it, the approval and the service check refuse and the scheduled event is
parked under Sitting B6 as before.

**Setup makes the scheduled events itself instead of parking them (SPB-097).** Before, setup had no model service
and no write approval, so `jobs.mjs` was refused and `Core.ChangeLog_Prune` landed under Sitting B6. Now:
- **`scaffold-workspace` step 5.4** runs the suite's `autonomous/scripts/setup.mjs`, which writes the `autonomous`
  block into `.claude/mendix-project.json`: `app` (the app name in kebab-case), `modelPort` (`mcpPort + 1000`),
  `reviewPort` (8810), each moved on to a free one when a workspace beside it or a model-service token on the machine
  already uses it (listed under `notes:`, recorded in the ledger). It also pre-approves the `mendix` server and makes
  `work/tickets/`. No hands-off run starts from this. What else the block changes in a starter workspace (on 11.12.x
  `app-run.mjs` names `run-app.ps1`; the approval hook's plan protections; the workspace doctor's port checks) is in
  `docs/starter-decisions.md`. The GitHub repo step that was 5.4 is now 5.5.
- **Check 3**, after the connection test and before Sitting A, runs `revive.mjs --model-service` once: the Studio Pro
  Josh opened at the kickoff has no model service, so it is closed and reopened through the suite (usually a few
  minutes, at worst about 40; run in the background). If it refuses or the service still doesn't answer, the ledger
  says so and the scripts that need it park their items (Sitting B6) as before. Then `setup-approval.mjs start`
  records setup's write approval: this app's setup only, never a hands-off run, never once ticket work starts, at
  most 24 hours from its last `start`.
- **`new-mendix-project`**: on resume, `setup-approval.mjs start` again and `revive.mjs --model-service --dry-run`; it
  reopens Studio Pro for real only while the ledger shows Sitting A not handed out. After that, items needing the
  service wait for the final pass.
- **The final pass** (`manual-steps.md`) renews the approval and runs `revive.mjs --model-service --dry-run`. If that
  would close Studio Pro, Claude first asks Josh whether his Sitting B work is saved (the final pass's one question),
  then runs `revive.mjs --model-service --no-force`, which never force-stops; a Studio Pro that doesn't close is handed
  back to Josh. Sitting B now opens by telling Josh to save first. The pass ends with `setup-approval.mjs end`, after
  which model writes wait for a ticket's Gate 1 approval and plan.
- `scaffold-core-module`, `scheduled-jobs.md` and the README say setup has both things `jobs.mjs` and
  `restructure.mjs` need; Sitting B6 is only the fallback when the service can't be reached or the approval can't be
  renewed. `scaffold-model-structure` now quotes revive's worst case as about 36 minutes (was about 15).
- A new test, `test/setup-model-service.test.mjs`, runs `setup.mjs` on a workspace filled from the starter's
  templates (the block and the launch's model service come out set) and keeps the setup skills' commands present and
  pointing at scripts the suite has.
- **Proven live on Studio Pro 11.12.6** (the suite's throwaway made starter-style): Studio Pro opened by hand reopened
  with the model service, the event made under setup's approval landed in `Core/997. Scheduled Events` with `mx check`
  0 errors, `--no-force` left an unsaved Studio Pro open, and `end` closed the approval for good. Not run as one full
  new-app setup from the kickoff.

## 2.2.0 (2026-12-10)

**Needs mendix-agentic 2.25.0** (the dependency is now `^2.25.0`). Nothing for an existing project to do; templates
already copied into a project keep their old wording until someone updates them.

**Claude creates the starter's scheduled events itself (SPB-054).** `scaffold-core-module` makes `Core.ChangeLog_Prune`
(daily 04:00, Server time) and `add-email` makes `Core.SendQueuedEmails` (every 2 minutes) with the suite's `jobs.mjs`,
each disabled in the model and moved into `997. Scheduled Events`; check 8 reads the folder back. The old manual step
made them enabled; to run one locally, `jobs.mjs event-set <Module.Event> --enabled true`, then off again. Sitting B2
is gone (the other item numbers are unchanged). If `jobs.mjs` is refused (no model service, or model writes not
approved), the event is parked with its exact shape: under Sitting B6 in a setup run, or in the ticket's manual steps.
`add-email` gives copy-pasteable move commands.

**Commits go through version-control (SPB-078).** The `new-mendix-project` and `scaffold-model-structure` skills, the
unit-testing reference, the setup's manual-steps list (Sitting B8) and the workspace templates (`CLAUDE.md`,
`gitignore`) say commits and pushes of the app go through the suite's `version-control` skill or a
hands-off run's `commit.mjs`, not "Josh commits from Studio Pro". Setup doesn't commit; the next session does.

## 2.1.0 (2026-11-16)

**The environments step is part of `new-mendix-project`.** Nothing for an existing project to do.

- A new app's setup no longer offers a separate `scaffold-environments` skill. Step 9 (still skipped unless
  the kickoff says `with environments`) now reads `new-mendix-project/reference/environments.md`, and the
  `environments.md` and `environment-register.md` templates moved to `new-mendix-project/templates/`. The steps,
  questions and checks are unchanged; ask for "set up the environments" or "check the register" as before.
- The theme's widget check keeps one short fingerprint per core widget instead of every string (the snapshot went
  from 1,839 lines to 45). It still passes on 11.15.0 and still names the widgets that changed after an upgrade;
  it no longer lists the strings that changed, so re-read the named widget's file.

## 2.0.3 (2026-11-16)

**Old ticket numbers removed.** Nothing for a project to do, and nothing behaves differently.

- Comments, a test name, a reference page and this changelog no longer cite the old planning tickets.

## 2.0.2 (2026-11-14)

**Needs mendix-agentic 2.2.0** (the dependency is now `^2.2.0`). Nothing for an existing project to do.

- Scaffold check 2 confirms the twelve git **ask** rules are in `permissions.ask` and none in `permissions.deny`. The
  settings template's comment says those commands wait for Josh's approval (refused in hands-off runs). The template
  still holds no git rules; the upgrade writes them.

## 2.0.1 (2026-11-13)

**Needs mendix-agentic 2.1.0** (the dependency is now `^2.1.0`). Nothing for an existing project to do.

- The git guard is gone from the suite: a new app's settings comment and the scaffold no longer mention it, and the
  scaffold's check 2 now confirms the twelve git deny rules are in `.claude/settings.json` (the upgrade adds them).
- New apps no longer refuse or ask about git commit, push or other git changes; only the six destructive git commands
  are denied. The settings template holds no deny rules itself: step 5's upgrade writes them, and check 2 confirms it.

## 2.0.0 (2026-11-13)

**Needs mendix-agentic 2.0.0** (the dependency is now `^2.0.0`). Nothing for an existing project to do: the starter
only sets up new apps.

- New apps no longer get a mirror: `scaffold-mirror` and its scripts are gone, and nothing in the kickoff waits on a
  mirror step.
- A new app's settings file now sets `screenDemo.target` to `"app"`; its `.gitignore` and `CLAUDE.md` no longer
  mention `mirror/`.
- The kickoff override words `no remote` and `no mirror git` are gone; an old kickoff line using them now stops to ask.
- Every step's text uses the suite's six gates (1 understand, 2 plan, 3 build, 4 review, 5 prove, 6 summary);
  design-options is offered for Gate 1 (it runs at the suite's design level 3 or 4).
- A new test (`starter-workspace.test.mjs`) checks the starter names no retired gate, setting or mirror step.

## 1.4.2 (2026-11-08)

- scaffold-model-structure runs open-studio-pro's revive as a background command and waits for it, instead of with a
  10-minute command timeout: from mendix-agentic 1.26.0 a restart can take up to about 15 minutes, and cutting it
  short can leave Studio Pro closed. Exit 1 now also covers another agent holding the input lock. Text only;
  nothing for a project to do.

## 1.4.1 (2026-11-05)

- scaffold-mirror expects 13 generate steps (suite 1.18.0 added "widgets" first). Text only.

## 1.4.0 (2026-11-05)

Needs mendix-agentic 1.18.0.

- **Error checks on 11.12.x:** model-structure check 3 and core-module check 1 give both argument shapes
  (`filters.documentNamePrefix` on 11.15, `documents: [{documentType, documentName}]` on 11.12.x). Every whole-app
  check (model-structure 7, verification 2 and B4, Unit Testing step 6, security B3, the Sitting B final pass) names
  each document on 11.12.x, which has no whole-app check: `new-mendix-project/reference/manual-steps.md`, "The
  whole-app error check".
- **The first migration test can fail:** `UT_SUB_Migration_HasRun_TrueForAppliedRow` commits its own row.
  The old `..._TrueAfterMarkApplied` set up through MarkApplied, which calls HasRun, so it stayed green with HasRun
  inverted. Existing starter apps: replace the old test the same way.
- **The scaffold-mirror scripts read the project settings through the suite's reader;** an unset
  `checkout` is `main`, and a setting of the wrong kind fails the project-file check.
- **`create-mirror.mjs --no-remote` records `mirror.remote: false`** when the kickoff says `no remote` or
  `no mirror git`. It writes nothing into a settings file that fails its check and never replaces a non-block setting.

## 1.3.2 (2026-11-04)

- The mirror's workspace notes no longer list the fast lane's screenshot comparison as dropped: suite 1.12.0
  brings it back. Text only; nothing for a project to do.

## 1.3.1 (2026-11-04)

- The model-structure step runs `revive.mjs` with a 10-minute command timeout, since a restart takes longer
  than the default 2. A timeout counts as a failed restart, so the step is parked. A connection call that
  times out later in the setup is no longer sent to `revive.mjs` automatically. Needs mendix-agentic 1.11.1.

## 1.3.0 (2026-11-04)

- **The model-structure step creates modules one at a time and checks Studio Pro after each one**
  with the suite's `revive.mjs`. If Studio Pro has gone silent (11.12.6 did, twice, after a new app's
  third module), it is restarted by itself and the setup carries on with nobody stepping in.
  Needs mendix-agentic 1.11.0.

## 1.2.0 (2026-11-03)

- **A new app's `CLAUDE.md` holds only its own sections**: name, purpose, where things are, and its
  own rules. The general rules come from the suite at session start, and the house style from the
  suite's `starter-house-style.md`; the project file sets `"conventions": "starter"` for that.
  `scaffold-environments` and `scaffold-mirror` no longer hand text for the manual. Needs
  mendix-agentic 1.7.0.

## 1.1.0 (2026-11-03)

- **A new app's mirror comes from the suite**: `create-mirror.mjs` copies mendix-agentic's
  `mirror/template` (it moved there from `scaffold-mirror/template`) and records the engine files as
  the suite's, so the app's mirror upgrades with the suite and an edit to the engine is caught. It
  prints one more line, `record engine` (`7 passed`). Needs mendix-agentic 1.6.0.

## 1.0.3 (2026-11-03)

- **A new workspace's project file turns on what used to be on by default**: the backup after every
  turn (`backup.autoPush`), the starter's naming check (`naming.rules: "starter"`) and signing in as
  each role in checks and demos (`workflow.roleScreens`). Needs mendix-agentic 1.5.0, where these
  became opt-in.

## 1.0.2 (2026-11-03)

- **A new workspace's Gate 1 is the suite's** (`mendix-agentic:gate-1-understand`), not Josh's
  personal skill, its gate notes name the board skills, and its project file has `jira.server`
  ready beside `jira.site` and `jira.project`. Needs mendix-agentic 1.4.0.

## 1.0.1 (2026-11-03)

- **A new workspace loads released versions from GitHub.** `scaffold-workspace` adds the marketplace
  as `JoshNorris-Titan/mendix-agentic#release` instead of the laptop folder, and records the installed
  suite version in `.claude/mendix-project.json` (`"suite"`) with the suite's `upgrade-suite` script.
  Needs mendix-agentic 1.1.0 for that script.

## 1.0.0 (2026-11-03)

- **Split from the suite.** mendix-starter is now only new-app setup and the add-ons, and needs
  `mendix-agentic` 1.x, which installing it brings. Its setup steps call the suite's scripts through
  `scripts/suite.mjs`. A new workspace adds the `mendix-agentic` marketplace and installs
  `mendix-starter@mendix-agentic`. History before 1.0.0 is in the suite's `CHANGELOG.md`.
- The theme compile and check (`compile-theme.mjs`, `check-theme.mjs`) are the suite's now; `scaffold-theme`
  runs them through `scripts/suite.mjs`, and its templates' comments name the suite's copies.
- Each setup skill that runs suite tools says `${CLAUDE_PLUGIN_ROOT}` is the starter's folder (in the repository
  or the plugin cache), because `new-mendix-project` reads them as plain files where it isn't filled in.
- `scripts/suite.mjs` finds the suite beside it in the repository; from the plugin cache it uses the version
  this project installed (project, local or user scope) before any other cached copy.
