# mendix-agentic

The suite: Josh's Claude Code plugin for building in any Mendix app over the Studio Pro connection
(the `mendix` MCP server). Every project turns it on; a new app gets it from the `mendix-starter`
plugin in the same repository, which needs it. Until 0.9.3 both were one plugin named
mendix-starter; its history is in `CHANGELOG.md`.

**Supported Studio Pro versions:** 11.12.2 to 11.18.0, all 16 releases (11.12.2 to 11.12.9, 11.13.0, 11.14.0, 11.15.0,
11.16.0, 11.16.1, 11.17.0, 11.17.1, 11.18.0). Each has a row in `lib/studio-pro-versions.mjs` from a run on that version;
what a run hasn't shown is unknown there and takes the careful route.
The table by version is in `skills/studio-pro-authoring/reference/tested-limits.md`. Any other version is careful throughout.

## What it does

- **Safety checks (hooks):**
  - a guard on the git commands that throw away uncommitted model work (`hooks/guard-discard.mjs`): `git reset`,
    `checkout`, `restore`, `clean`, `stash` and `switch` wait for Josh's yes, for that one command
    (refused outright in a hands-off run and for a subagent). The ask rules in the project's
    `.claude/settings.json` stay behind it; see *Git ask rules* below. Other git (commit, push, merge, branch -D and
    the rest) is not asked about by the suite: where a project allows the shell tools outright it runs
    without a prompt, and the project's own rules (`CLAUDE.md`) say when Claude commits;
  - a version-control guard (`hooks/guard-vc.mjs`): a commit, push or pull through `version-control` needs no ask
    (Josh undoes one he didn't want; push and pull since 2.16.0); a switch or new branch runs only when Josh's latest
    message asks for it, and that message is the go-ahead (no confirm box since 1.23.0);
  - a command-write guard (`hooks/guard-exec.mjs`): mxcli only reads (its model writes, the
    REPL, `diag --fix`, `tui` and `mxcli docker` are refused), including inside `bash -c`, `powershell -Command`,
    `cmd /c` and `eval`. It stops the ordinary forms of an honest mistake and is not a sandbox. Shell writes to files,
    in the checkout or anywhere else, are not checked (since 2.12.0, SPB-038).
    Mendix's own `mx` may write the model (since 2.43.0, SPB-191) with the app closed in Studio Pro; where the app is in
    git, a restore point is taken first. Run `mx check` after it: these writes aren't in the error-check record;
  - Studio Pro commit and push refused, and running the app allowed per workspace;
  - a restore point before every model write (`hooks/pre-write.mjs`, one hook that also runs the
    builder's brief check and the first-write proof below, each part isolated from the others);
  - a gate that holds the end of a turn until every written document passes `ped_check_errors`;
  - before a session's first model write, proof of which app the connection serves (from outside
    the app) and that the checkout isn't behind the server (`which-app.mjs`,
    `checkout-current.mjs`). When the server can't be asked, writes are refused until Josh says yes, which covers
    that session with that Studio Pro. A check that fails or runs out of time refuses the write; `workspace-doctor.mjs` checks ports, `.mcp.json`, stray agent
    settings and whether Claude Code trusts the workspace in one go;
  - on every call to the connection, reads included, a check that the app that answers is this project's
    (`hooks/connection-app.mjs`, SPB-304): another app's is refused, one that can't be told gets a note, once a
    minute in each session. A session in a second checkout inside the workspace is compared with that checkout.
    Only "it is this project's" is kept, for the port that session's account uses: a minute, longer (10 minutes
    at most) where Windows is slow to say who serves the port, so a port that changes hands is seen within that time. A call waits 15 seconds
    at most for Windows to say it. After one that waited in vain, calls wait 5 seconds at most for 2 minutes, then one waits up to 15 again: where
    Windows always needs over 15 seconds the app is never proven and the note is all that comes of it, and where it needs 5 to 15 the note
    ends after those 2 minutes. Only a connection named `mendix` is watched; session start names any
    other that leads to a Studio Pro (SPB-309);
  - before every page write, whichever connection tool makes it, a before-value record, and after it a report of what the write lost
    that the error check can't see, Data grid 2 styling included (`page-guard.mjs`); who can see
    each widget is compared at QA once the app has run (`role-visibility.mjs`);
  - a builder agent the Developer uses (`model-builder`) that can write only the documents in its brief;
  - read-only review agents;
  - outward-facing wording limits: a Jira or Confluence write, or a hands-off commit, with a word
    the project forbids is refused (`outward-wording`);
  - a failure log per project (`lib/failures.mjs`, SPB-193): each Studio Pro call that failed or timed out, and each
    call a suite hook refused, counted in `.claude/state/failures.json` (never in git). Session start shows up to three
    that keep coming back; `node <suite>/lib/failures.mjs` lists them all. It is advice only. Of
    an error it keeps only words from a fixed list, so names, values and secrets are left out
    (`studio-pro-authoring/reference/scripts.md`);
  - an automatic backup of the workspace repo that never pushes a commit someone else authored.
- **Working process:** seven roles, the same in every project, each a skill: `project-manager` (one
  local page with the plain-language summary, the acceptance criteria and the open questions),
  `ui-ux-designer` (only when a screen changes: true-to-life designs on a page of their own),
  `solution-architect` (the plan), `developer`, `code-reviewer`, `qa-tester` (a result against each
  acceptance criterion, and the demo) and `release-manager` (the summary). The Project Manager, Designer,
  Architect and Release Manager stop for Josh; the Developer stops only for his review-level pick.
  Until 3.0.0 these were Gates 1 to 6; the old words and records still work. Beside them: `next-task` (the top of the list the project keeps, or
  its board, or in list-mine mode every board ticket assigned to Josh; read-only on the board),
  `screen-demo` (captioned videos made in a hidden browser: proof that a ticket's change
  works, recorded on the local app during QA or on a deployed environment once deployed,
  by `screenDemo.target`; feature demos and how-to tutorials to share; release videos and
  before-and-after videos), `handoff`,
  `design-options` (the helper workflow behind the Designer's levels 3 and 4), `pre-commit-check`, `check-logs`, `release-runbook`, `cloud-deploy`
  (builds a commit and deploys a build when Josh asks: backup first on Production, a look at whether it runs, and the way back), `cloud-backups`
  (makes, downloads, restores and deletes backups, and empties an environment: a fresh backup first, a restore on Josh's own request, an emptying or a deletion after his yes), `cloud-environment`
  (settings, start, stop, scaling, tags and webhooks; it says which lines of the environment register to update), `portal-project`
  (the project's team, permissions and technical contact, making a Mendix project and deleting one; people's access goes on Josh's own request, a deletion and a change to his own access after his yes), `company-lookup`
  (looks things up in the company's Catalog, project categories and audit log; it changes nothing), `feedback-and-stories`
  (lists new app feedback with its screenshots, drafts tickets that are filed after Josh's yes, changes a feedback item's status, reads Mendix's own board, adds epics, stories and tasks to it, and changes stories), `deployment-summary`
  (the tickets a build carries, written up for management with their videos). The cloud skills
  (`check-logs`, `release-runbook`, `deployment-summary`, `cloud-dev-proof`) share one read-only Mendix
  Cloud connection, `lib/mendix-cloud.mjs` (GET only). `portal-access` says what Josh's token can do in the Mendix
  Portal for a project, keeps that one token encrypted for the machine (`lib/mendix-token.mjs`), and holds the connection
  for changes (`lib/portal.mjs`): a fixed list (`lib/portal-actions.mjs`: reads, since 3.3.0 building and deploying, since 3.4.0 environments, the project itself, feedback and the Mendix board, since 3.9.0 backups), the project's own app only, shown first,
  and only because Josh asked for it (`hooks/guard-portal.mjs`, `lib/portal-yes.mjs`); see *Josh's go-ahead* below.
- **Review:** the review level is picked after the build, from what was built (Josh picks; a
  hands-off run picks and records why). The reviewer reads the ticket and the project's own rule files itself (they win over its checklist; the starter's house style binds only a project marked `conventions: "starter"`), works out from
  history what the ticket changed, reviews the changed code, theme, docs and deployment files as
  well as the model, flags files that shouldn't ship and agent settings inside the checkout,
  confirms existing anonymous access survives a security change (`anon-access.mjs`), and ends
  with a deploy checklist that names who does each item and where, or says none.
- **Proof:** each changed screen in the running app beside the design Josh approved,
  every difference named; for a theme styling change, every screen the changed rules can reach
  (`qa-tester/scripts/style-reach.mjs`), with before and after pictures where the project allows
  running the app. A passing test counts only once it has been shown able to fail
  (`run-unit-tests.mjs --expect-red`); `cloud-dev-proof` proves a change on the Mendix Cloud dev
  environment after it is deployed, into one evidence file (off unless a project turns it on).
- **Autonomous mode:** `autonomous`, switched on per workspace. A ticket runs from plan to its
  pushed ticket branch with no person in the loop but one approval on a review page (the plan);
  anything with no route is parked and shown. Proven on all 16 supported versions, each by one small ticket (a flow and its unit
  test) on a test app, and on copies of real projects on 11.12.2 and 11.17.0; any other version is refused
  until a project's onboarding proves it.
  It binds only a run's own sessions, and a project's own rule files win over the role skills
  (`reference/run.md`).
- **Authoring guide:** `studio-pro-authoring`, with what the connection can and cannot do,
  tested per Studio Pro version.
- **Opening Studio Pro:** `open-studio-pro`, which opens the project's checkout from its settings, with a
  dry run, and refuses when it isn't safe (open elsewhere, wrong version, port taken, low memory).
- **Version control:** `version-control`, the one way Claude commits, pushes, pulls or changes branch
  in the checkout: a commit, push or pull needs no ask, a switch or new branch runs when Josh asks. Commit, push and
  pull press Studio Pro's own buttons (Studio Pro open); when the server and the branch both have new work, Studio
  Pro combines the two by rebase (merge if Josh's message says so), and a clash is backed out; a commit pushes the
  result, a pull never pushes. A pull over uncommitted changes commits them locally first. Switch and
  new branch run with Studio Pro closed and nothing uncommitted.
- **Marketplace modules:** `marketplace-update` lists which are behind (any Studio Pro) and, on 11.17.0,
  updates one with the project's own changes to it kept, after Josh's yes; an update that can't be finished is put back.
- **A newer Studio Pro:** `upgrade-studio-pro` says what moving the app would break (tried on a throwaway copy), then, after
  Josh's yes, converts it on a branch of its own, cleans up, and ends with one page of what still needs a person. A failed
  conversion is put back. Before that it warns when the path of the app's folder or its `.mpr` is too long for the new version. After
  the first start in a newer Studio Pro it offers, and only offers, to commit the action files Studio Pro wrote anew on their
  own (`generated-files.mjs`). Any that lost code or a comment, has something staged, or changed in a way Studio Pro isn't known to
  change them is left out and named. The documentation above a JavaScript action's function is the exception: Studio Pro replaces it by
  the model's, so the file is committed and every line of it that is gone is named (not `@param` and `@returns` ones).
- **Versions:** `upgrade-suite`, and a session-start note when the project is behind the newest
  release.
- **Optional:** `lint-toolkit`, the mxcli lint rules and shortcut commands, off unless a project
  turns it on (`"lint": { "enabled": true }`). A project that lints keeps a register of turned-off
  rules and accepted findings, each with its reason (`lint-register.mjs`).

**Settings** in `.claude/mendix-project.json`. Every hook, skill script and hands-off run reads them
through one reader, `lib/settings.mjs` (`node lib/settings.mjs [field | steps | floor]` prints them
for a workspace when run in it, or with `--workspace <dir>`). Each is optional; "existing" is what a project gets when it doesn't set the
field, and anything added since 1.4.0 starts off. The starter writes a new app's own values.
Settings the suite retired (below the table) never make a file fail: the suite reads past them, and
the workspace doctor and session start name each one to delete or rename.

| Setting | Existing | What it does |
| --- | --- | --- |
| `name` | none | the project's name |
| `checkout` | `"main"` | the folder holding the Mendix checkout, relative to the workspace |
| `mpr` | the only `.mpr` there | the app file in the checkout |
| `mcpPort` | none | the Studio Pro connection's port |
| `studioProVersion` | none | the Studio Pro version (x.y.z), checked against the versions hands-off runs are proven on. It also picks the `ped_check_errors` argument shape (error gate, `check-all.mjs`, reviewer: `filters` on 11.15.0 to 11.16.1, `documents` on 11.12.2 to 11.14.0, both when unset or not proven) and whether a write saves itself (11.12.5 to 11.12.9 and 11.15.0 to 11.18.0); all of it is in `lib/studio-pro-versions.mjs`, and any other version takes the careful route. On 11.17.0 to 11.18.0 the connection has no `ped_*` tools: the suite reads, writes and checks through `lisp_run_script` scripts (`studio-pro-authoring/reference/studio-pro-11.17.md`, `studio-pro-11.18.md`). From 11.15.0 it commits and pushes through Studio Pro's own handlers with no window, after checking the app for errors itself |
| `localAppUrl` | `"http://localhost:8080"` | where the local run answers |
| `identity.modules` | none | modules the connection's app must have, checked before the first write |
| `identity.marker` | none | `{ "path", "contains" }`: a marker file the project already keeps inside its app, read over the connection |
| `workflow.rules` | `["CLAUDE.md"]` | the project's own instruction files, which win over the suite |
| `workflow.skip` | none | `["plan"]`: the project leaves out the plan stop (Josh's approval of the summary, and of the design when a screen changes, is the go-ahead; the Solution Architect still writes the plan file). The only step a project can leave out |
| `workflow.tests` | none | an end-to-end test repository |
| `workflow.roleScreens` | `false` | a hands-off run's prove step signs in to the local app as each role |
| `naming.rules` | none, no check | the rule set the reviewer applies: `"starter"` (`rules/naming.json`) or a rules file in the workspace |
| `standardMendixMode` | `false` | `true`: standard Mendix mode. The suite builds with Mendix's own widgets: a table is a Data grid 2, and layout grids, group boxes, combo boxes and the app's other stock and Marketplace widgets are used where they fit (`studio-pro-authoring/reference/pages.md`, *Standard Mendix mode*). The builder, the plan, design options and the reviewer follow it, session start and the workspace doctor say it is on, and the Data grid 2 styling checks run as before. `false`: tables are hand-built (`grid-tables.md`), as always |
| `docs.emailCatalog` | none (the starter's `"docs/email-catalog.md"` for a starter-style project) | where the project's list of emails lives, relative to the workspace; the reviewer checks every new email has an entry there. Unset elsewhere: no email-list check |
| `keepInCheckout` | none | agent files the project keeps inside its checkout on purpose, relative to the checkout (e.g. `["CLAUDE.md", ".claude"]`): the workspace doctor shows them instead of warning, and the reviewer's brief names them so it doesn't flag them as strays. Any other agent file in the checkout still warns, unless the checkout's git ignores it (then no commit carries it, and the doctor shows it). In a checkout that is its own git repo, an agent folder with no file in it (such as the empty `.claude/agent-memory/` Claude Code makes when a session runs from the checkout) is shown, not warned, with a note to run sessions from the workspace folder; SVN versions empty folders, so there it still warns. A review agent's memory note is refused when the session runs from the checkout or a folder inside it: any folder at or above the session's folder that holds an .mpr, or the checkout a workspace's settings name. Session start warns the session itself where a workspace's settings name the checkout holding its folder, or where the session's own folder, or the top of its git repository, holds an .mpr (not at the top of a workspace whose settings name another checkout). A folder inside an SVN checkout, or inside any checkout that isn't a git repository, that no workspace's settings name is refused by the guard but not warned about. Neither happens when this setting lists `.claude` (or `.claude/agent-memory`); the guard reads it only from the checkout's own settings and the folder just above it, so a deeper checkout such as `apps/main` is still refused. Nor is session start's warning given at the top of a workspace that is its own checkout (`checkout: "."`). Known limit: a session started in the checkout doesn't read the workspace's `.claude/settings.json`, where the suite is turned on (Claude Code reads it from the folder the session starts in), so the warning shows there only where the suite is turned on some other way, such as user settings |
| `lint.enabled` | `false` | the lint and shortcut-command toolkit, and lint before every commit: a new finding on what the change touched, not accepted in the register, stops it |
| `lint.register` | `"docs/lint-register.md"` | where the lint register lives, relative to the workspace |
| `lint.exclude` | `["System"]` | modules every lint run and the register leave out |
| `allowRunApp` | `false` | Claude may run and stop the app locally; when it isn't `true` that is refused, and only Josh sets it; needed for the local screen demo and for QA's pictures (the app beside the design, and before and after pictures of a styling change), and for QA's whole-app error check, the local build (on a connection with no `execute_handler`, as on 11.12.x, 11.13.0 and 11.14.0, it also needs the `autonomous` block, for `run-app.ps1`; without either, QA falls back to `ped_check_errors`, which on those versions takes `documents`, so checks only the plan's documents) |
| `backup.autoPush` | `false` | commit and push the workspace repo after every turn |
| `tests.unit` | `true` | `false`: the project has no unit tests, and no step writes, proposes or runs them; the clicks to try are listed instead |
| `tests.unitFolder` | none (the starter's `"Core/995. Unit Tests"` for a starter-style project) | `"<Module>/<folder path>"` where unit tests sit; the steps that write tests and the test scripts read it. Unset elsewhere: Claude proposes one before the first test |
| `tests.newEndToEnd` | `true` | `false`: a spec a change broke is fixed, but no new end-to-end spec is added unless Josh asks for one by name; a hands-off run's commit refuses a new spec file (`*.test.*` or `*.spec.*`; not a fixture or a moved spec) |
| `preCommit.checks` | none | the project's own checks before a commit, in order, after lint: `[{ "name", "run", "cwd" }]` (`run` a shell command, `cwd` relative to the workspace). Any that fails stops the commit (`pre-commit-check` step L; a hands-off run's QA), and so does a `lint` or `preCommit` setting written wrongly |
| `jira.site`, `jira.project` | none | the ticket board for `next-task` (its Jira path and list-mine mode) and the Release Manager's comment |
| `jira.server` | `"atlassian"` | the Atlassian connector's server name in this workspace |
| `jira.cloudId` | looked up | the site's id, when looking it up from `jira.site` isn't wanted |
| `jira.postComments` | `true` | `false`: Claude never comments on the board. The Release Manager gives its approved summary in a fenced block to paste, and the `outward-wording` hook refuses Jira comment writes on any server: a Jira tool (one with "jira" in its name, server included) that isn't a read, by its leading verb (get, list, search, read, fetch, find, lookup, query, view, show, retrieve, download), and has "comment" in its name or carries a comment anywhere in its input (an issue edit or transition that adds one, JSON text included). Worklogs and other writes aren't refused (the `outward.forbid` wording check still applies to them). A value that isn't `true` or `false` counts as `false`; unset or `null` takes the default. `next-task` and reading tickets still work |
| `nextTask.from` | `"list"` | where `next-task` takes the next task from: `"list"` the project's own list file, `"jira"` the board's To Do column (its Jira path) |
| `outward.forbid` | none | words never allowed in anything posted or committed; whole words, any case, plurals count; `word*` for any ending |
| `cloud.appId` | none | the Mendix Cloud app, for logs, builds and release checks |
| `cloud.subdomain` | none | the app's Cloud subdomain, another way logs and builds find the app |
| `cloud.proofOnDev` | `false` | `true` runs `cloud-dev-proof` after each push that deploys |
| `screenDemo.target` | `"app"` | what `screen-demo` records: `"app"` the local run after the work, `"deployed"` a deployed development, sandbox or test environment once the change is deployed |
| `screenDemo.deployed.url` | none | the deployed environment's address (https; `<cloud.subdomain>-<env>.mendixcloud.com`, which needs `cloud.subdomain` and an environment with no production word in it (prod, production, prd, live), or `<app>-sandbox.mxapps.io`; any address when `screenDemo.deployed.production` is on); without it nothing is recorded there |
| `screenDemo.deployed.production` | `false` | `true`: the deployed address is production. It is then always look only (change accounts too), and it is the only place the name checks run; dev and test hold test data and are never checked |
| `screenDemo.deployed.environment` | none | the deployed environment's name (`"acceptance"`); a production word in it makes the address count as production, so it is refused unless `production` is on |
| `screenDemo.deployed.signInPath`, `usernameField`, `passwordField`, `signInButton`, `passwordEnv` | Mendix's standard `/login.html`, `#usernameInput`, `#passwordInput`, `#loginButton`, `MX_DEV_PASSWORD` | the deployed environment's sign-in page, for an app with its own (Titan Time) |
| `screenDemo.deployed.changeAccounts` | `[]` | test accounts that may press buttons that change data there (never on production); anyone else only looks |
| `screenDemo.capture` | `"screencast"` | how a video is made: `"screencast"` the browser's own frames, encoded sharp by the suite; `"playwright"` Playwright's recorder (blurrier; also the fallback) |
| `screenDemo.mustNotAppear` | `[]` | names and details that must never be on screen on production (plain text, or `/pattern/flags`); one that shows stops the run and no MP4 is made. Checked on production only |
| `screenDemo.hide` | `[]` | selectors hidden in every recording: clutter a viewer shouldn't see (a chat bubble, a release banner, a feedback tab) |
| `screenDemo.mask` | `{}` | text swapped in every demo and tutorial (a proof shows the app as it is), `{ "<text>": "<shown instead>" }`; a key written `/pattern/flags` is a regular expression. To dress a video (`{ "manual_consultant": "Jordan Smith" }`) |
| `conventions` | none | `"starter"`: the project follows the starter's house style (`studio-pro-authoring/reference/starter-house-style.md`), and session start says so |
| `reservedPorts` | none | ports the workspace doctor treats as taken, beside Mendix's 8080 and 8090 |
| `launch.lockWaitMinutes` | `10` | how long a launch (`open-studio-pro.ps1`, a hands-off run's `open-app.ps1`, `revive.mjs`) waits, from the start, for Studio Pro to open the app (its `.mpr.lock`), in whole minutes from 1 to 15. A slow machine that times out while Studio Pro is still opening the app can set it higher; anything else is warned about and 10 is used |
| `trustWorkspace` | `true` | the hands-off kickoff trusts the workspace in Claude Code before it starts a session, so the project's own `permissions.allow` applies there (it writes only this workspace's entry in `~/.claude.json`, keeping a `.mendix-agentic.bak` copy; `node lib/workspace-trust.mjs` does the same by hand, `--check` only looks). `false`, or a value that isn't `true` or `false` (read as `false`; unset or `null` takes the default): the suite never trusts it. It never takes away trust given earlier. **A proof copy defaults to `false`** (SPB-115): a workspace whose own folder name has the word `proof` or `throwaway` in it, standing alone and digits allowed after it (`spb-throwaway`, `throwaway-1117`, `tt-proof`, `spb-049-proof-b`, `SPB-153-proof2`; not `waterproof`), isn't trusted unless its file sets `true`. `workspace-doctor.mjs` shows whether the workspace is trusted and why it opts out |
| `autonomous` | off | the block that switches hands-off runs on (`skills/autonomous/scripts/setup.mjs` writes it; `reference/run.md`). Without it no run starts |
| `autonomous.app` | the project's name, as kebab-case | the run's name for the app (state, logs, the app list the PowerShell scripts read) |
| `autonomous.reviewPort` | `8810` | the port of the run's local review page |
| `autonomous.reviewLink` | `http://127.0.0.1:<reviewPort>` | the review page's address as the run links it |
| `autonomous.modelPort` | `mcpPort` + 1000 | the port of the model service (`model.mjs`), which the suite's launches start: a hands-off run's (`open-app.ps1`) and Josh's own (`open-studio-pro.ps1`, which needs `autonomous.app` too) |
| `autonomous.studioProArgs` | `["--enable-automation-mode"]` | the arguments a run opens Studio Pro with (Josh's own launch adds none) |
| `autonomous.commitVia` | `"git"` | how a run commits: `"git"` on the command line, or `"studio-pro"` through Studio Pro's own Version Control (`commit.mjs`; a named exception to the safety floor) where a command-line commit would break the project's deploys |
| `autonomous.runConfiguration` | none | the run configuration Studio Pro is set to before a run opens it, for a project with several |
| `autonomous.loadPlugin` | `false` | `true`: the kickoff loads the suite into the run's sessions only, for a workspace that doesn't enable it itself |

**Fixed, not settings.** These were settings no project set, and are now the same everywhere: Studio
Pro is installed in `C:/Program Files/Mendix/<studioProVersion>`; the checkout should be on `main` (or a
ticket branch); Josh's own launch adds no arguments, needs 1.5 GB free and runs when a session's work first needs the app (not at session start);
the first-write checks always run and a checkout behind the server always stops the write; the review
level is picked after the build and risky plans always get a critic; the next-task list is
`docs/next-tasks.md`; the Jira path takes `statusCategory = "To Do"`; commit messages start with the ticket
key; the required label is `AI Generated Summary`; the dev environment is `Development` and logs are read from
`Production` unless Josh names another; recordings go to `Desktop\artifacts\recordings`. A file that still sets one of
them works as before; the value is ignored. `checkoutWrites` (removed in 2.12.0 with the shell's checkout-write check)
is ignored the same way and can be deleted.

**The next-task list** (`next-task`). A project keeps its own list of what to do next, and
`/next-task` takes the top of it: the first item as written (never re-sorted or skipped), read in
full and started with the Project Manager. A parked item at the top (a `[parked]` or `[on hold]` tag, or "parked"
or "on hold" in its note or a detail line under it) makes it stop and ask; a missing or empty list
says so in one line. It never edits an outside board. To start a list, copy
`skills/next-task/templates/next-tasks.md` to `docs/next-tasks.md`. **How the list is filled is
the project's rule, not the suite's:** write it in one of the project's rule files under a heading
`Next-task list` (any level), for example:

```markdown
## Next-task list

Josh adds items by hand. Before taking one, add every ticket assigned to Josh in the board's To Do
column that isn't on the list yet, at the bottom, as "<KEY> | <summary> | Jira <KEY>".
```

`next-task` reads every such section and follows it before it takes the top item; filling writes the
list file only. A project whose list *is* its Jira board's To Do column sets `nextTask.from: "jira"`,
and `next-task` takes the top To Do ticket by its Jira path (board order).

**The core.** `core.md` holds the rules that are true in every session, and session start gives it to
every session in a project on the suite: which rules win, the safety floor, working in the
app, how work runs, the working style. A test keeps it under 5,000 characters. The detail is in the
skills, so a project's `CLAUDE.md` holds only its own rules.

**Which rules win, and the safety floor**, are in `core.md`: Josh in the session, then the
project's rules, then its settings, then the suite's defaults. No setting switches off a floor check
except the one named there (`autonomous.commitVia: "studio-pro"`).

## Windows' firewall question

The first time a program listens for connections, Windows asks "Do you want to allow public and private networks to
access this app?". While that is open Studio Pro can't be brought to the front, so the suite can't start the app, commit
or pull through its window (SPB-273). It can come from another project's app, and it stays until it is answered.

- **It is named.** Those steps stop with one `BLOCKED-BY-PROMPT` line saying which program Windows asks about. Session
  start, `workspace-doctor.mjs` and a hands-off kickoff look for it before any work.
- **Who answers.** Claude may press Allow (`allow-windows-prompt.ps1`) for a `java.exe`, `javaw.exe` or `node.exe`
  under Program Files, and nothing else; any other question waits for Josh.
- **Set up once per machine.** `windows-prompt.ps1 -Action rules` lists the Java and Node programs Windows would still ask
  about and prints the command that stops it, to run as administrator once Josh approves that list. A new Java is a new
  program, so the list shows it again. It covers private and domain networks: on a public one Windows can still ask. The firewall and its warnings stay on.

## Git ask rules

Two things keep git from throwing away a ticket's uncommitted model work.

**1. Josh's yes** (`hooks/guard-discard.mjs`, SPB-281). Claude Code's permission box was once answered by stray
input, so it isn't enough on its own. A `git reset`, `checkout`, `restore`, `clean`, `stash` or `switch` from Bash,
PowerShell or Monitor is refused, and Josh is shown the exact command and its folder. When all he sends after that is a plain yes, the same
command, unchanged, goes through once.

### Josh's go-ahead

For git, the Portal and writes to an unproven checkout alike, what counts is what Josh himself sent in the session
(`lib/portal-yes.mjs`, `lib/typed-message.mjs`, SPB-298). There is no code to type back.

- **A Portal change to Production or the whole company, one that destroys data and one to people's access goes because he asked for
  it.** Claude runs it with a few of his own words (`run <code> --asked "deploy the latest to Production"`), and the guard looks
  them up in Claude Code's record of the session. Words he didn't send there in the last day don't count, nor do words he took back
  since. Any no in the message he asked with, or in one after it, makes Claude ask first ("don't", "stop", "without", "later"), and so does any message Claude hasn't read yet; also when it was
  about something else: that costs one question, and his yes is then the words. A condition or another moment in it ("if", "when", "after", "tonight") makes Claude ask too, and what he pasted isn't his words. One message starts one deploy or restore on an environment, and any
  other change once for each value; trying again takes a new word from him, unless nothing was sent the first time. He is shown the change and the words it went by.
- **What can't be undone is shown to him first and waits for a plain yes,** also when he asked for it: deleting a project, a backup, a
  webhook or a setting's value, emptying an environment, changing his own access, and the git commands above. A question, a condition or another subject isn't a yes. One yes covers one of them, unless he says both, all or them.
- **A yes to writes on an unproven checkout covers the session,** until he sends only `no` or `stop`, Studio Pro restarts or a day
  passes without a write.
- His messages count from a terminal, from the desktop app, and when sent while Claude works. Not counted: a suggestion
  he accepted (one stray Enter does that), a message a program, a timer or another agent sent, and any on a Claude Code version that doesn't record
  how a message was sent (2.1.357 does).
- Limits: whether his words really ask for this change, and now, is Claude's to judge, and so is a message that calls it off in words the guard doesn't know. Input another program types into the terminal looks like his.

- It also sees `git -C <path> reset`, `git -c x=y ...`, `git.exe`, a full path, and a command inside `&&`, `;`, `|`,
  `cmd /c`, `bash -c`, `powershell -Command`, `eval`, `$( )`, `xargs`, `ssh` or `node -e`.
- Forms that can't lose anything need no yes, written exactly so: `git stash list` (also with `--format`),
  `git stash show` (also with `-p`, `--stat` or a stash), `git clean -n` (also with `-d`, `-x`, `-q` or a path), `git switch -c <new>`, and any of
  the six with only `--help`. Not `git checkout -b <new>`: it silently ends an unfinished merge, where git refuses
  `git switch -c <new>`. The ask rules below may still ask.
- A command that only mentions one (a commit message, a search, `echo`) goes through. When the guard can't tell, it wants the yes.
- Refused outright: in a hands-off run, in a session a program started, and from a subagent.
- Not seen: a script file's own commands (so also a script written and run in one command),
  `source <(...)`, `printf ... | sh`, a command joined from pieces at run time, `powershell -EncodedCommand`, and an alias in git's
  config. It stops mistakes, not a program written to get round it.
- **Which tools (SPB-296).** Every shell check (this one, the command-write guard, version control, the Portal, the builder's scope and
  the plan's approval) reads Bash, PowerShell and Monitor, the three Claude Code tools that take a shell command. A Monitor that only
  watches a WebSocket has no command and passes; one with neither is refused.
- **Through Monitor the answer is the same as through Bash, or stricter.** Monitor ends its command at a time limit (30 minutes at
  most), which could cut a write off half way. So these are refused there, to be run with Bash: `vc.mjs`'s steps, `commit.mjs`, Studio Pro's commit
  scripts, the conversions (`convert.mjs`, `convert-flow.mjs`), a plain `git commit` or `git push`, a Portal change, and an `mx` command that isn't known to
  only read. Limit: known by how the command is written, so another script isn't stopped, and neither is an `mx` command run by `xargs`,
  `find -exec`, `node -e` or `coproc`, which the command-write guard doesn't see from Bash either.
- **Watching a plan** passes when it only reads: `tail -f <plan> | grep --line-buffered <text>`, or a `while`/`until` loop of plain
  reads and `sleep`. Limit: one with a variable, `$( )`, a redirect to a file or a program the check doesn't know is refused, from Bash
  and Monitor alike.
- **By Claude Code's docs, not tried here:** the Bash ask rules below also cover Monitor
  ([tools reference](https://code.claude.com/docs/en/tools-reference)), so it has none of its own; and the shell calls Code Mode's
  `REPL` makes reach hooks as Bash ([Code Mode](https://code.claude.com/docs/en/code-mode)).
- **Not covered:** a command run by another MCP server's tool, a plugin's own monitor (`monitors.json`), a hook, or one Josh types himself with `!`.

**2. Twelve ask rules** in each project's `.claude/settings.json`, kept as a second line for when the hook isn't loaded.
So **Claude Code's own box may still follow his yes**: Josh answers it too. Since 2.2.0 they are ask rules, not deny
rules, so he can:

```json
"permissions": { "ask": [
  "Bash(git reset:*)",   "PowerShell(git reset:*)",
  "Bash(git checkout:*)", "PowerShell(git checkout:*)",
  "Bash(git restore:*)", "PowerShell(git restore:*)",
  "Bash(git clean:*)",   "PowerShell(git clean:*)",
  "Bash(git stash:*)",   "PowerShell(git stash:*)",
  "Bash(git switch:*)",  "PowerShell(git switch:*)"
] }
```

The list lives in `lib/git-ask.mjs`. The upgrade (`upgrade-suite`) takes exactly these twelve out of
`permissions.deny` (where 2.1.0 put them; every other deny entry stays) and adds any missing to
`permissions.ask`, after what the project already asks for; it parses and rewrites the file, so every setting
keeps its meaning but the layout is re-indented, and a second run changes nothing. It does this before anything
else and whatever the install's source, so a test copy that loads the suite from a folder gets them too (its
install is still refused). Only the shared `.claude/settings.json` counts, because it is what everyone working
in the project gets. While any is missing from `permissions.ask`, or still in `permissions.deny`, session start
says so and the workspace doctor warns. A project can ask for more, never fewer. To refuse one outright, a
project denies a narrower form (say `Bash(git reset --hard:*)`): the upgrade takes the suite's own twelve,
written exactly, out of deny.

**Commit, push and the rest are not asked about by the suite.** A command the project's own allow rules
cover runs without a prompt: everything, where the allow list has a bare `"Bash"` or `"PowerShell"` (as
the starter's template and several projects do), or just that command under a rule such as
`Bash(git commit:*)`; anything else gets Claude Code's usual prompt. When Claude commits is the project's own
rules (its `CLAUDE.md`); in the Mendix checkout the suite's way in is `version-control`, which commits, pushes and
pulls without an ask and changes branch only on Josh's word. An unwanted commit is reverted by hand.

What the rules do and don't catch, on Claude Code 2.1.325.

Proven live (the ask form, and earlier the deny form):

- With a bare `"Bash"` and `"PowerShell"` allow, the ask rules stopped `git switch -c x` and `git reset --hard`
  from both tools in a headless `claude -p` run, in the default mode and in `bypassPermissions`: not run, and
  the uncommitted change stayed. Without the rules the same calls ran and threw it away.
- With a prompt tool answering Yes (standing in for Josh at the prompt), each of those calls was asked about and
  then ran; under 2.1.0's deny rules the same prompt tool was never asked. Other git (`git branch`,
  `git status`) was never prompted.
- In the deny form, a rule matched a part of a compound command (`cd . && git checkout -- a.txt`) and
  every form of the subcommand, read-only `git stash list` included.

From Claude Code's docs (code.claude.com/docs/en/permissions and /permission-modes), not tried live:

- Rules are checked deny, then ask, then allow, and a matching ask rule prompts even when an allow rule also
  matches. Ask rules are among the actions no mode auto-approves, so they also prompt in auto mode; a
  PreToolUse hook's `"allow"` doesn't skip them; ask and deny rules match any part of a compound command.
- In `dontAsk` mode an ask-rule call is refused rather than prompted.

Claude doesn't try another form of a refused command.
The rules cover every form of the six (a bare `git checkout` matches the same rule), in every repo of the workspace.
Branch changes in the Mendix checkout go through `version-control`, which runs git from its own script.

- A rule matches the start of each command, so git with any option before the command (`git -C <path> reset`,
  `git -c x=y reset`), git run by full path or as `git.exe`, inside
  `bash -c`, or from a script are not caught by the rules; the yes covers all of these but the script.
  The suite's own scripts (restore points, hands-off runs, `vc.mjs`)
  run git themselves and are not affected.

## Workspace trust: what it keeps, and its accepted limits

`lib/workspace-trust.mjs` (the `trustWorkspace` setting) is the suite's one writer of Claude Code's own config. Since
SPB-116 it writes the file back in the file's own layout: its encoding and byte-order mark, its line end (CRLF, LF
or a lone CR), its indentation (none, and over 10 spaces, included; a one-line file stays on one line) and exactly
what follows the JSON (a blank line, a space), so a file claude wrote comes back byte-for-byte apart from the
workspace's entry (a test checks each layout). Not kept: a mix of line ends (all become the first kind), any layout
other than JSON.stringify's (spacing round `:` and `,`, a nested object on one line in a multi-line file, uneven
indentation), a UTF-16 file's odd last byte, and what JSON can't carry over (a number too long for a JavaScript
number, a repeated key, an escape written differently from JavaScript's own, the place of a key that is a whole
number). Claude Code writes none of these; the `.mendix-agentic.bak` backups keep the exact bytes. Every tool
matcher in `hooks/hooks.json` is `*` or anchored round all of it (`^(Bash|PowerShell)$`, never `^Bash|PowerShell$`,
which is `^Bash` or `PowerShell$`), so a tool whose name only contains another's never reaches the other's hook,
whichever way Claude Code reads a matcher (a test checks them all, and that look-alikes such as `BashOutput` miss).

Two limits are accepted, not fixed:

- **Another config folder doesn't see the trust.** It is written to the config the kickoff runs under
  (`$CLAUDE_CONFIG_DIR/.claude.json`, else `~/.claude.json`), which is the config the run's own session reads, so
  the run that needs it always has it. An interactive window started under a different `CLAUDE_CONFIG_DIR` (another
  account's folder) reads its own file and asks the trust question itself, where Josh answers it. Writing every
  account's config would widen the one write to `.claude.json` Josh approved (SPB-103, SPB-105) to files the run
  never reads, for a window that already has a person to answer.
- **A gap of microseconds before the rename.** Just before it replaces the file, the step checks the file's bytes are
  still the ones it read, and redoes the change if not; after the rename it checks the result. A writer that changes
  the file between that check and the rename itself (no lock-free compare-and-replace exists for a file on Windows or
  elsewhere) would have its change replaced. Claude Code's own config writes take the same `<file>.lock` the step
  holds for the whole change, so only a writer that ignores that lock can fall in the gap, and the call's timestamped
  backup holds the file as the step found it.

## Using it

A project turns the suite on at project scope (`mendix-agentic@mendix-agentic`) and describes itself
in `.claude/mendix-project.json`. New-app setup and the email, SSO and record-link add-ons are in the
`mendix-starter` plugin. Decisions behind every piece are in `docs/starter-decisions.md` at the
repository root. Tests: `node --test plugins/mendix-agentic/test/*.test.mjs`; a release also runs the
starter's and `planning/tools`' tests (*Releasing*, step 2).

**Tests that need the screen.** Four files show real windows: `convert-ui-search`, `nested-sign-in`, `sign-in-box` and
`uia-hung`. They are named, with what each shows, in `test/screen-helpers.mjs`, and nowhere else decides it: a test there
is defined with `onScreen`. A new file that isn't named there fails `screen-helpers.test.mjs` when it uses a fixture that shows a
window, or makes a Windows Forms or WPF one with `New-Object` in PowerShell of its own and doesn't place it far off the screen; a
window made another way isn't noticed, so name such a file yourself. While an
agent has the mouse and keyboard on the machine they are skipped, with "the screen is in use: ..." as the reason. A skipped
test hasn't passed: before a release, run those four files again once the screen is free.

Two full runs on one machine at once (two agents, two worktrees) take turns on `screen-demo-live`'s tests: they
record a real browser and check the video to a tenth of a second, which a second recording at the same moment upsets,
so each test takes a cross-run lock, `mx-screen-demo-live.lock` in the temp folder (SPB-198). The wait is not
bounded: the run that gets the lock first usually keeps it through that file, so the other run's `screen-demo-live`
can wait out the whole file, 30 minutes or more on a loaded box, and its full run takes that much longer. It is not
stuck: every 30 s it writes `screen-demo-live: waiting for ...\mx-screen-demo-live.lock, held by pid N for S s` to
stderr, where S is the time since the holder last wrote or refreshed the lock (it refreshes it every 60 s while a test
runs), not how long that pid has held it. A lock whose process has ended, with no process named after a minute, or not
refreshed in 11 minutes is taken over (`took over a stale lock`), so a killed run never blocks the next one for long. Kept unbounded on purpose: a
bounded wait would skip those tests in the second run, and a full run that skipped them isn't a full run.

## The mirror (retired)

Until 2026-11-13 the suite carried a UI mirror: a generated React copy of each app, shown at a
step of its own before the build. It was retired. Its job, seeing a change before
it is built, moved to the Designer's page (a true-to-life design of the part that changes); its checks
moved to QA (the running app beside that design, and the screens a styling change can reach).
The engine, its tests, the port hooks and the nightly check are gone; the history is in
`CHANGELOG.md`.

## Versions and upgrades

**A real project loads a released version from GitHub.** Its `.claude/settings.json` declares the
marketplace on the `release` branch, identically in every project, and turns the suite on:

```json
"extraKnownMarketplaces": {
  "mendix-agentic": {
    "source": { "source": "github", "repo": "JoshNorris-Titan/mendix-agentic", "ref": "release" },
    "autoUpdate": false
  }
},
"enabledPlugins": { "mendix-agentic@mendix-agentic": true }
```

(`claude plugin marketplace add` writes the block without `autoUpdate`; that's the same thing, since
a marketplace that isn't Anthropic's defaults to off.) Then install it for the project, once on each
machine: `claude plugin install mendix-agentic@mendix-agentic --scope project`. The project stays on
the version it installed, and records it in `.claude/mendix-project.json` as `"suite": "<version>"`.

Every project declares the marketplace the same way because Claude Code keeps one record per
marketplace name for the whole machine: projects naming different refs, or one naming a folder,
would keep overwriting each other. The `ref` is a branch that only moves at a release, not a
per-project tag. If the machine already knows `mendix-agentic` from another source, an install
uses that source until the record is replaced (*Moving off the laptop folder*, below).

**Behind.** The session start never waits on GitHub, which is slow from here (about 6 seconds to
list the tags and 15 or more to read a changelog). It reports what the last background check
found, and when that is more than an hour old it starts a new check for the next session. So a
release is announced at the first session start after a check has seen it, usually within about
an hour. A failed check keeps what was already known. It stays silent when GitHub has never been
read (offline, or no stored credential for the private repo). If the project is behind, the session
and Josh are told the newest version and what the releases in between bring. A project that still
declares a laptop-folder marketplace is told to switch instead. Nothing moves until Josh asks.

**Upgrade** is one step: ask for it (the `upgrade-suite` skill), or run
`node <suite>/skills/upgrade-suite/scripts/upgrade.mjs` in the project (`--check` to preview). It
updates the project's install to the newest release, records the version, and prints the changelog
in between. An app with the starter gets both on their newest release, also when only the starter is behind; Claude Code then
lists the suite with its commit (`3.5.0-c8a6225ef04e`), which the suite reads as the plain version (SPB-274). First, whatever the install's source, it moves the suite's git rules in `.claude/settings.json` from
`permissions.deny` to `permissions.ask` and adds any missing;
the rules come from the copy of the script that runs, so a project picks up a release's new rules by running the
upgrade again once that release is loaded (session start says so until they are there). Then
`/reload-plugins` and commit `.claude/mendix-project.json` (and `.claude/settings.json`). It refuses, changing nothing, when
`.claude/mendix-project.json` isn't a JSON object; it changes only the `"suite"` value there, leaving the rest of the
file exactly as written. It runs `claude` by its full path from `PATH`, never from the project folder, and without
any inherited `GIT_DIR`-style variables. A recorded `"suite"` that isn't a version is pointed at the
upgrade, not a reload.

**Test copies** (the throwaway app, proof copies, starter rehearsals) don't declare the marketplace.
They load the repository's files directly, so they always run the current, unreleased work:

```
claude --plugin-dir "C:\Users\Josh\code\JoshNorris-Titan\mendix-agentic\plugins"
```

(a folder of plugins loads both the suite and the starter). Hands-off runs started from the
repository's copy of the suite load it the same way with `"autonomous": { "loadPlugin": true }`
(the suite only, from the folder the kickoff runs from). A starter rehearsal is scaffolded like a
real app and then turned into a test copy as below. Don't declare a laptop-folder `mendix-agentic` marketplace
anywhere: it would replace the GitHub one for every project on the machine. To turn a copy into a
test copy, delete its `mendix-agentic` entries from `extraKnownMarketplaces` and `enabledPlugins` by
hand and run `claude plugin uninstall <plugin>@mendix-agentic --scope project` there. Never run
`claude plugin marketplace remove` for that: run where it is the last declaration Claude Code
can see, it removes the marketplace for the whole machine, uninstalling the suite from every
project and deleting its data.

**Moving off the laptop folder** (done on Josh's laptop on 2026-11-03): with
the projects' and user settings switched to the block above, the machine's record still named the
folder. `claude plugin marketplace update` keeps the recorded source, so the record was replaced
with `claude plugin marketplace remove mendix-agentic`, then
`claude plugin marketplace add "JoshNorris-Titan/mendix-agentic#release" --scope project`. The
remove uninstalls the suite everywhere, so each real project then ran
`claude plugin install mendix-agentic@mendix-agentic --scope project` again.

**Releasing** a new suite version, from the repository on `main`, in Git Bash:

1. Take the release lock first: `node .claude/lib/release-lock.mjs start <version>`. While it is there,
   this repository's auto-push (the Stop hook, run with `--enabled`) commits and pushes nothing under
   `plugins/`, so a release half done is never pushed as an "Auto-update".
2. Bump `version` in `plugins/mendix-agentic/.claude-plugin/plugin.json`, add its `CHANGELOG.md`
   section (what a project gets, and anything it must do), and run the tests: every set, whichever plugin is
   being released, since the starter and `planning/tools` load the suite's files. All must pass before tagging:

   ```bash
   node --test plugins/mendix-agentic/test/*.test.mjs
   node --test plugins/mendix-starter/test/*.test.mjs
   node --test planning/tools/*.test.mjs
   ```

   `planning/tools`' tests (`apps`, `fetch-log`, `open-app`, `studio-box`) aren't in either plugin's folder,
   so a run of the plugin's tests alone misses them (two were failing unseen when 2.27.0 was released, SPB-130).
   Look at the skipped ones too: a test skipped because the screen was in use hasn't passed (*Using it*).
3. Commit and tag, then push `main`, move `release`, and push the tag last. Projects hear about a
   release from its tag, so the tag goes up only once `release` carries it. Remove the lock last:

   ```bash
   git tag -a mendix-agentic--v<version> -m "mendix-agentic <version>"
   git push origin main
   git push origin 'mendix-agentic--v<version>^{commit}:refs/heads/release'
   git push origin mendix-agentic--v<version>
   node .claude/lib/release-lock.mjs end
   ```

   - **`release-lock.mjs start <version>`** writes `.claude/state/release.lock` (the version, the Claude Code
     process it belongs to when it can find one or `--pid <n>`, and an expiry, 2 hours by default;
     `--minutes <n>` sets it, up to 24 hours). It refuses if a lock already exists; run `end` first if that
     release is over. `show` prints the lock.
   - **A stale lock still holds `plugins/`.** Once it has expired, or the process that took it has ended,
     auto-push reports it as stale at the end of each turn but keeps holding `plugins/` until `end` removes it.
   - **Without a lock, a version bump holds `plugins/` too.** A `plugin.json` version that differs between the
     working tree, `HEAD` and where the branch last met `origin` (a bump not yet pushed) holds `plugins/`, and unpushed commits touching
     `plugins/` are not pushed, until the release is pushed. Auto-push never pushes a tag (`--no-follow-tags`,
     the branch named in full) and does nothing on a detached `HEAD`.

4. The starter releases the same way with its own `mendix-starter--v<version>` tag. `release` carries
   both plugins, so only move it to a commit where every plugin changed since the last release has
   had its version bumped. Otherwise a fresh install gets unreleased files under an old number.
