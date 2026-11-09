# mendix-agentic

The suite: Josh's Claude Code plugin for building in any Mendix app over the Studio Pro connection
(the `mendix` MCP server). Every project turns it on; a new app gets it from the `mendix-starter`
plugin in the same repository, which needs it. Until 0.9.3 both were one plugin named
mendix-starter; its history is in `CHANGELOG.md`.

## What it does

- **Safety checks (hooks):**
  - a git guard: in the Mendix checkout git may only look, in the plain shapes it knows
    (`hooks/look-only.mjs`), and anything else is refused; destructive git is refused everywhere; other
    git changes ask first, except in repos the project lists in `git.freeRepos`;
  - a version-control guard (`hooks/guard-vc.mjs`): `version-control` runs only for the step Josh's
    latest message asks for (commit, push, pull, switch, new branch), and that message is the go-ahead (no confirm box since 1.23.0);
  - a command-write guard (`hooks/guard-exec.mjs`): mxcli and mx only read (their model writes, the
    mxcli REPL, `diag --fix`, `tui` and `mxcli docker` are refused), and no Bash or PowerShell command writes into the
    checkout (redirections, file commands, cmdlets), except in the folders listed in
    `checkoutWrites.allowedPaths`. It stops the ordinary forms of an honest mistake and is not a
    sandbox: a link made earlier in the same command and then written through, a script file's own
    writes, and the Write and Edit tools are not covered. A project whose `checkout` is the workspace
    itself (`"."`, like the throwaway) has every shell write in the workspace refused, on purpose: the
    whole workspace is the app, so it lists the folders it writes;
  - Studio Pro commit and push refused, and running the app allowed per workspace;
  - a restore point before every model write, the mirror's `npm run port -- <Page> --apply` included;
  - a gate that holds the end of a turn until every written document passes `ped_check_errors`
    (a page the port wrote too);
  - a write-time naming check;
  - before a session's first model write, proof of which app the connection serves (from outside
    the app) and that the checkout isn't behind the server (`which-app.mjs`,
    `checkout-current.mjs`); `workspace-doctor.mjs` checks ports, `.mcp.json`, stray agent
    settings and the mirror's `mendix` package against `studioProVersion` in one go;
  - before every page write a before-value record, and after it a report of what the write lost
    that the error check can't see, Data grid 2 styling included (`page-guard.mjs`); who can see
    each widget is compared at Gate 6 once the app has run (`role-visibility.mjs`);
  - a builder agent for Gate 4 (`model-builder`) that can write only the documents in its brief;
  - read-only review agents;
  - outward-facing wording limits: a Jira or Confluence write, or a hands-off commit, with a word
    the project forbids is refused (`outward-wording`);
  - an automatic backup of the workspace repo that never pushes a commit someone else authored.
- **Working process:** the gates (understand, plan, mirror, build, review, prove, summary; Gate 1
  is the suite's own `gate-1-understand`), `next-task` (the top of the list the project keeps, or
  its board), `next-ticket` and `my-tickets` (read-only on the board),
  `screen-demo` (a
  captioned recording of the change: the local app when review closes, the design mirror at its
  hand-off, or cloud dev after a deploy, by `screenDemo.target`), `handoff`,
  `design-options`, `pre-commit-check`, `check-logs`, `release-runbook`, `deployment-summary`
  (the tickets a build carries, written up for management with their videos).
- **Review:** the review level is picked after the build, from what was built (Josh picks; a
  hands-off run picks and records why). The reviewer reads the ticket and the project's own rule files itself (they win over its checklist; the starter's house style binds only a project marked `conventions: "starter"`), works out from
  history what the ticket changed, reviews the changed code, theme, docs and deployment files as
  well as the model, flags files that shouldn't ship and agent settings inside the checkout,
  confirms existing anonymous access survives a security change (`anon-access.mjs`), and ends
  with a deploy checklist that names who does each item and where, or says none.
- **Proof:** a passing test counts only once it has been shown able to fail
  (`run-unit-tests.mjs --expect-red`); `cloud-dev-proof` proves a change on the Mendix Cloud dev
  environment after it is deployed, into one evidence file (off unless a project turns it on).
- **Autonomous mode:** `autonomous`, switched on per workspace. A ticket runs from plan to its
  pushed ticket branch with no person in the loop but two approvals on a review page (the plan,
  then the mirror); anything with no route is parked and shown. Proven on Studio Pro 11.12.6 and 11.12.2;
  other versions, 11.15 included, are refused until a project's onboarding proves them.
  It binds only a run's own sessions, and a project with its own rules, mirror and gates can
  name them so a run follows its steps (`reference/run.md`).
- **Authoring guide:** `studio-pro-authoring`, with what the connection can and cannot do,
  tested per Studio Pro version.
- **Opening Studio Pro:** `open-studio-pro`, which opens the project's checkout from its settings, with a
  dry run, and refuses when it isn't safe (open elsewhere, wrong version, port taken, low memory).
- **Version control:** `version-control`, the one way Claude commits, pushes, pulls or changes branch
  in the checkout, when Josh asks. Commit, push and pull press Studio Pro's own buttons (Studio Pro
  open); when the server has moved on and Josh asks for the whole round ("commit, pull and push"), Studio
  Pro combines the two by rebase (merge if he says so) and pushes, and a clash is backed out. Switch and new
  branch run with Studio Pro closed and nothing uncommitted.
- **Versions:** `upgrade-suite`, and a session-start note when the project is behind the newest
  release.
- **Optional:** `lint-toolkit`, the mxcli lint rules and shortcut commands, off unless a project
  turns it on (`"lint": { "enabled": true }`). A project that lints keeps a register of turned-off
  rules and accepted findings, each with its reason (`lint-register.mjs`).

**Settings** in `.claude/mendix-project.json`. Every hook, skill script and hands-off run reads them
through one reader, `lib/settings.mjs` (`node lib/settings.mjs [field | steps | floor]` prints them
for a workspace when run in it, or with `--workspace <dir>`). Each is optional; "existing" is what a project gets when it doesn't set the
field, and anything added since 1.4.0 starts off. The starter writes a new app's own values.

| Setting | Existing | What it does |
| --- | --- | --- |
| `name` | none | the project's name |
| `checkout` | `"main"` | the folder holding the Mendix checkout, relative to the workspace |
| `mpr` | the only `.mpr` there | the app file in the checkout |
| `mcpPort` | none | the Studio Pro connection's port |
| `studioProVersion` | none | the Studio Pro version (x.y.z), checked against the versions hands-off runs are proven on, and against the mirror's `mendix` package (`engine.mjs`, session start and the workspace doctor warn when the mirror is not pinned to exactly this version). It also picks the `ped_check_errors` argument shape (error gate, `check-all.mjs`, reviewer: `filters` on 11.15.x, `documents` on 11.12.x, both when unset or untested), whether a write saves itself (11.12.6, 11.15.x), and the mirror manual's save and build clocks |
| `localAppUrl` | `"http://localhost:8080"` | where the local run answers |
| `identity.modules` | none | modules the connection's app must have, checked before the first write |
| `identity.marker` | none | `{ "path", "contains" }`: a marker file the project already keeps inside its app, read over the connection |
| `workflow.rules` | `["CLAUDE.md"]` | the project's own instruction files, which win over the suite |
| `workflow.steps` | the suite's Gate 1 to 7 | the project's name for each step (`understand`, `plan`, `mirror`, `build`, `review`, `verify`, `summary`) |
| `workflow.skip` | none | steps the project leaves out: `"plan"` (no plan stop; Gate 1's approval is the go-ahead), `"mirror"` |
| `workflow.mirror` | `"mirror"`, if it exists | the mirror's folder |
| `workflow.tests` | none | an end-to-end test repository |
| `workflow.roleScreens` | `false` | a hands-off run's verify step signs in to the local app as each role |
| `review.pickLevel` | `"after the build"` | `"plan"` keeps the plan's review level with no stop after the build |
| `review.planCritic` | `true` | a critic reads risky plans before Josh does |
| `naming.rules` | none, no check | the rule set the write-time naming check applies: `"starter"` (`rules/naming.json`) or a rules file in the workspace |
| `standardMendixMode` | `false` | `true`: standard Mendix mode. The suite builds with Mendix's own widgets: a table is a Data grid 2, and layout grids, group boxes, combo boxes and the app's other stock and Marketplace widgets are used where they fit (`studio-pro-authoring/reference/pages.md`, *Standard Mendix mode*). The builder, the plan, design options and the reviewer follow it, session start and the workspace doctor say it is on, and the Data grid 2 styling checks run as before. `false`: tables are hand-built (`grid-tables.md`), as always |
| `docs.emailCatalog` | none (the starter's `"docs/email-catalog.md"` for a starter-style project) | where the project's list of emails lives, relative to the workspace; the Gate 5 reviewer checks every new email has an entry there. Unset elsewhere: no email-list check |
| `keepInCheckout` | none | agent files the project keeps inside its checkout on purpose, relative to the checkout (e.g. `["CLAUDE.md", ".claude"]`): the workspace doctor shows them instead of warning, and the reviewer's brief names them so it doesn't flag them as strays. Any other agent file in the checkout still warns, unless the checkout's git ignores it (then no commit carries it, and the doctor shows it) |
| `lint.enabled` | `false` | the lint and shortcut-command toolkit, and lint before every commit: a new finding on what the change touched, not accepted in the register, stops it |
| `lint.register` | `"docs/lint-register.md"` | where the lint register lives, relative to the workspace |
| `lint.exclude` | `["System"]` | modules every lint run and the register leave out |
| `mirror.verifyThrough` | `"M5"` | the milestone the mirror's checks enforce through; a step above it is listed as not yet in scope |
| `mirror.nightly` | `false` | `true`: the mirror's nightly check runs as a scheduled job on this machine (Windows), made to match at each session start |
| `mirror.nightlyTime` | `"02:00"` | when the nightly check starts, local time |
| `allowRunApp` | `false` | Claude may run the app locally without asking |
| `backup.autoPush` | `false` | commit and push the workspace repo after every turn |
| `git.freeRepos` | none | side repositories inside the workspace (each the top of its own repo) where a plain `git -C <repo>` add, commit, push to the repo's own network remote, or branch switch goes through without asking (the exact shapes are in the CHANGELOG's 1.10.0 entry); anything else asks, destructive forms are refused, and a Mendix repo never counts. It trusts the listed repo's own files (links, hooks, aliases): list only repos nothing untrusted writes into |
| `checkoutWrites.allowedPaths` | none | folders inside the checkout, relative to it (`/` or `\`, `*` for one folder name), that a Bash or PowerShell command may write, for files the project edits there on purpose (`["theme/web", "themesource/*/web"]` for a theme, `".claude/lint-rules"` for lint rules kept beside the app). Everywhere else in the checkout, and in any other Mendix app folder (a `.mpr` beside `mprcontents`, `theme`, `javasource` or the like), the shell's writes are refused (`guard-exec.mjs`). It never lets mxcli or mx write the model |
| `tests.unit` | `true` | `false`: the project has no unit tests, and no step writes, proposes or runs them; the clicks to try are listed instead |
| `tests.unitFolder` | none (the starter's `"Core/995. Unit Tests"` for a starter-style project) | `"<Module>/<folder path>"` where unit tests sit; the steps that write tests and the test scripts read it. Unset elsewhere: Claude proposes one before the first test |
| `tests.newEndToEnd` | `true` | `false`: a spec a change broke is fixed, but no new end-to-end spec is added unless Josh asks for one by name; a hands-off run's commit refuses a new spec file (`*.test.*` or `*.spec.*`; not a fixture or a moved spec) |
| `preCommit.checks` | none | the project's own checks before a commit, in order, after lint: `[{ "name", "run", "cwd" }]` (`run` a shell command, `cwd` relative to the workspace). Any that fails stops the commit (`pre-commit-check` step L; a hands-off run's Gate 6), and so does a `lint` or `preCommit` setting written wrongly |
| `jira.site`, `jira.project` | none | the ticket board for `next-ticket`, `my-tickets` and Gate 7's comment |
| `jira.server` | `"atlassian"` | the Atlassian connector's server name in this workspace |
| `jira.cloudId` | looked up | the site's id, when looking it up from `jira.site` isn't wanted |
| `jira.todo` | `statusCategory = "To Do"` | JQL for the board's To Do column, when it is narrower |
| `nextTask.from` | `"list"` | where `next-task` takes the next task from: `"list"` the project's own list file, `"jira"` the board's To Do column (through `next-ticket`) |
| `nextTask.list` | `"docs/next-tasks.md"` | the project's next-task list, relative to the workspace; filled by the project's own rules (below the table) |
| `commits.ticketKey` | `true` | commit messages start with the ticket key |
| `outward.forbid` | none | words never allowed in anything posted or committed; whole words, any case, plurals count; `word*` for any ending |
| `outward.label` | `"AI Generated Summary"` | the one required label line, exempt from `outward.forbid` |
| `gate1.output` | `"chat"` | `"page"` puts the Gate 1 summary on a local page with answerable questions |
| `cloud.appId` | none | the Mendix Cloud app, for logs, builds and release checks |
| `cloud.subdomain` | none | the app's Cloud subdomain, another way logs and builds find the app |
| `cloud.environments.dev` | `"Development"` | the dev environment's name, as the Portal shows it |
| `cloud.environments.production` | none (`"Production"` for logs) | the production environment's name |
| `cloud.proofOnDev` | `false` | `true` runs `cloud-dev-proof` after each push that deploys |
| `screenDemo.dir` | `Desktop\artifacts\recordings` | where demo videos are saved |
| `screenDemo.target` | `"app"` | what `screen-demo` records: `"app"` the local run, `"mirror"` the design mirror (at Gate 3's hand-off), `"dev"` cloud dev |
| `screenDemo.mirrorPort` | `5173` | the port of this project's mirror dev server; `MIRROR_URL` overrides it for one run |
| `screenDemo.dev.url` | none | cloud dev's address (https); without it nothing is recorded on dev |
| `screenDemo.dev.signInPath` | `"/login.html"` | dev's sign-in page |
| `screenDemo.dev.usernameField` / `passwordField` / `signInButton` | `#usernameInput` / `#passwordInput` / `#loginButton` | CSS selectors of dev's sign-in fields, for an app with its own sign-in page |
| `screenDemo.dev.passwordEnv` | `"MX_DEV_PASSWORD"` | the env variable holding the dev test account's password |
| `screenDemo.dev.changeAccounts` | `[]` | test accounts that may press buttons that change data on dev; anyone else only looks |
| `preflight.enabled` | `true` | `false` switches off the first-write checks and the page records (a named exception to the safety floor; every session says so) |
| `preflight.whenBehind` | `"stop"` | `"warn"`: a checkout behind the server is a warning, not a refusal |
| `conventions` | none | `"starter"`: the project follows the starter's house style (`studio-pro-authoring/reference/starter-house-style.md`), and session start says so |
| `reservedPorts` | none | ports the workspace doctor treats as taken, beside Mendix's 8080 and 8090 |
| `branch` | `"main"` | the branch the checkout should be on; the launcher, first-write check and doctor warn on another one that isn't a ticket branch |
| `launch.args` | none | extra arguments for Josh's own Studio Pro launch (`open-studio-pro`); hands-off runs keep `autonomous.studioProArgs` |
| `launch.minFreeRamGB` | `1.5` | the free memory `open-studio-pro` needs before it launches |
| `launch.onSessionStart` | `true` | a new session opens the app in Studio Pro (through `open-studio-pro`, with all its checks, as a background command it starts at once) when it isn't answering on `mcpPort`, and says when to reconnect with `/mcp`; `false` turns it off |
| `mirror.modules` | `[]` (every module not from the Marketplace) | the modules whose pages the mirror holds |
| `mirror.extraPages` | `[]` | single pages from other modules the mirror also holds |
| `mirror.defaultRole` | `null` (the first role that is not Anonymous) | the role mirror pages are shown as when neither the page nor the sample data names one |
| `mirror.plannedRoles` | `[]` | roles a design plans that the app does not have yet; the mirror offers them |
| `mirror.corpusFolders` | `[]` | extra folders of saved pages the translator's round-trip test reads |
| `mirror.stylingFastLane` | `true` | `false`: no styling fast lane, because the app's checkout is never written from the mirror |
| `mirror.remote` | `true` | `false`: the mirror repo never gets a remote and is never pushed |
| `autonomous.*` | off | hands-off runs (`setup.mjs`, `reference/run.md`) |

**The next-task list** (`next-task`, SPB-146). A project keeps its own list of what to do next, and
`/next-task` takes the top of it: the first item as written (never re-sorted or skipped), read in
full and started at Gate 1. A parked item at the top (a `[parked]` or `[on hold]` tag, or "parked"
or "on hold" in its note or a detail line under it) makes it stop and ask; a missing or empty list
says so in one line. It never edits an outside board. To start a list, copy
`skills/next-task/templates/next-tasks.md` to the `nextTask.list` path. **How the list is filled is
the project's rule, not the suite's:** write it in one of the project's rule files under a heading
`Next-task list` (any level), for example:

```markdown
## Next-task list

Josh adds items by hand. Before taking one, add every ticket assigned to Josh in the board's To Do
column that isn't on the list yet, at the bottom, as "<KEY> | <summary> | Jira <KEY>".
```

`next-task` reads every such section and follows it before it takes the top item; filling writes the
list file only. A project whose list *is* its Jira board's To Do column sets `nextTask.from: "jira"`,
and `next-task` hands over to `next-ticket` (board order, `jira.todo`).

**The core.** `core.md` holds the rules that are true in every session, and session start gives it to
every session in a project on the suite (SPB-111): which rules win, the safety floor, working in the
app, how work runs, the working style. A test keeps it under 5,000 characters. The detail is in the
skills, so a project's `CLAUDE.md` holds only its own rules.

**Which rules win, and the safety floor**, are in `core.md`: Josh in the session, then the
project's rules, then its settings, then the suite's defaults. No setting switches off a floor check
except the two named there (`autonomous.commitVia: "studio-pro"`, `preflight.enabled: false`).

## Using it

A project turns the suite on at project scope (`mendix-agentic@mendix-agentic`) and describes itself
in `.claude/mendix-project.json`. New-app setup and the email, SSO and record-link add-ons are in the
`mendix-starter` plugin. Decisions behind every piece are in `docs/starter-decisions.md` at the
repository root. Tests: `node --test plugins/mendix-agentic/test/*.test.mjs`.

## The mirror's engine

The mirror's engine (the components, the data and flow runtime, the translator and port, the scripts,
the tests, the mirror's `CLAUDE.md`) is the suite's, in `mirror/template`. `mirror/machinery.json` says
which files are engine; everything else in a project's mirror is the project's own (its screens,
sample data, generated pages and flows, overrides, layouts, menu, baselines) and is never touched.
`package.json` is the project's too, but an upgrade merges in the suite's npm scripts and any
dependency it lacks, never changing a version the project set; run `npm install` after.

**Reference pictures and the port report (1.12).** Every mirror keeps one committed picture per page in
`baselines/` (the project's own). Gate 3 first checks the set is current (and rewrites it, naming what
had moved, when it is behind), compares each change with every page (`npm run diff -- --reference`) and
rewrites the whole set after approval (`--update-reference`; a page that can't be shot cleanly is left out
and listed in `baselines/left-out.json`, and the rest are still written, with one theme). The styling fast lane compares only the
pages its SCSS reaches (`--reached-by <scss file>`), with one look from Josh.
At Gate 4, `npm run port:report -- <Page>` prints the report each ported page carries in the hand-off.

**The three sizes of check (1.17).** `npm run check -- <pages>` after every mirror change (must end
PASS or PENDING); `npm run gate` started in the background when Josh approves the mirror, its result
read at Gate 6 (`node scripts/verify.mjs --status gate`); `npm run nightly`, run by a scheduled job on
this machine when the project sets `mirror.nightly` (off by default; `mirror.nightlyTime`, default
02:00; it runs on battery too, and a night missed while the computer slept runs when it wakes), with a red result named at the next session start (`mirror/nightly.mjs status|sync|remove`).
The suite's own tests live under `test/suite/` and pick what they check from each app; one that
finds nothing suitable is NOT RUN, never passed. Which tests run at which size: `test/suite/sizes.json`
(the suite's) and `test/sizes.json` (the project's); every test file must be on one.

```
node mirror/engine.mjs status  --workspace <ws>   what is installed, what an upgrade would do
node mirror/engine.mjs upgrade --workspace <ws>   install or upgrade the engine; records .mendix-agentic/engine.json
node mirror/engine.mjs check   --workspace <ws>   refuses when an engine file was edited in the project
```

Each of them also prints a `WARN:` line (exit code unchanged) when the mirror's `mendix` package is not
exactly `studioProVersion`: another version, a range such as `^11.12.6`, or a `studioProVersion` that
isn't x.y.z. An upgrade never changes the project's version, so the fix is the project's: set it in the
mirror's `package.json` and run `npm install`.

`upgrade` writes nothing while any engine file would replace a change the project made (an edit since
the suite installed it or, the first time, any engine file that differs from the suite's). Each one
goes to the suite or into the project's own files, as Josh decides, and `--take-suite <path>` then
puts the suite's file back. It also stops (`CANNOT RUN:`) rather than let an older copy of the suite
overwrite a newer engine (`--allow-older` to go back on purpose). In the mirror, `npm run sync` (and `npm run engine:check`) refuses while
an engine file is changed; Gate 3 and session start say so too. New apps get their mirror this way
from the starter; `upgrade-suite` upgrades the engine after the suite.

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
in between. Then `/reload-plugins` and commit `.claude/mendix-project.json`. It refuses, changing nothing, when
`.claude/mendix-project.json` isn't a JSON object; it changes only the `"suite"` value there, leaving the rest of the
file exactly as written. It runs `claude` by its full path from `PATH`, never from the project folder, and without
any inherited `GIT_DIR`-style variables (SPB-254). A recorded `"suite"` that isn't a version is pointed at the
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

**Moving off the laptop folder** (done on Josh's laptop on 2026-11-03, studio-pro-box SPB-101): with
the projects' and user settings switched to the block above, the machine's record still named the
folder. `claude plugin marketplace update` keeps the recorded source, so the record was replaced
with `claude plugin marketplace remove mendix-agentic`, then
`claude plugin marketplace add "JoshNorris-Titan/mendix-agentic#release" --scope project`. The
remove uninstalls the suite everywhere, so each real project then ran
`claude plugin install mendix-agentic@mendix-agentic --scope project` again.

**Releasing** a new suite version, from the repository on `main`, in Git Bash:

1. Take the release lock first: `node .claude/lib/release-lock.mjs start <version>`. While it is there,
   this repository's auto-push (the Stop hook, run with `--enabled`) commits and pushes nothing under
   `plugins/`, so a release half done is never pushed as an "Auto-update" (SPB-262).
2. Bump `version` in `plugins/mendix-agentic/.claude-plugin/plugin.json`, add its `CHANGELOG.md`
   section (what a project gets, and anything it must do), and run the tests.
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
