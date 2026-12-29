# Studio Pro steps with no person

The connection (the `mendix` MCP server) can't reach everything. These scripts in `<scripts>` do
the rest through Studio Pro's internal model service, which the suite's launches start with a fresh
token each launch (`open-app.ps1`, and Josh's own `open-studio-pro.ps1` for a project with
`autonomous.app` and `autonomous.modelPort`), or through Studio Pro's own UI. Every command reads its change
back and refuses on a mismatch. Every model write first checks that the build is approved, because the approval hook only
sees connection tools:
- **A hands-off run:** the current ticket's plan approved on the review page.
- **A session Josh drives:** that, or his approval of the work: `work/project-manager/<ticket>.json` approved for its latest
  round and, unless it says `screenChanges: false`, `work/ui-ux-designer/<ticket>.json` too, drawn for that round (an older
  ticket's approved `work/gate-1/<ticket>.json` covers both), and the plan written (`work/plans/<ticket>.md`, or `<ticket>-<date>.md`). The ticket is `MENDIX_TICKET`
  when set, else the work in progress: the ticket whose record or plan changed last, approved or not (so an
  older ticket's approval never opens the gate for newer work; a run's review-page approval counts only for that
  same ticket). `node <scripts>/gate.mjs developer` says which ticket it checked.
- **A new app's setup (mendix-starter's `new-mendix-project`, SPB-097):** setup skips the roles, so it records
  its own approval: `node <scripts>/setup-approval.mjs begin` once in its workspace step, right after the workspace
  repo and settings are made (it needs no `.mpr`; it marks the setup as under way in
  `.claude/state/setup-approval.begun`, keyed by the workspace folder), then `start` (and again on each resume), `end`
  after its final pass (it removes the mark), `status` to check. `start` refuses where setup isn't under way: no mark
  that counts here (this folder's, not dated ahead, at most 30 days since `begin` or the last `start`) and no setup
  approval for this app that ran out in the last 3 days (a setup an older starter began before `begin` existed), so
  a workspace that only has a ledger (setup finished and kept it, a clone, a file copy in another folder, one the
  starter didn't make) gets nothing (SPB-132). A file copy carries the mark, but it counts only in the folder it
  names. `begin` refuses in a hands-off run, without `work/setup.md`, once ticket work exists, after end (the end
  marker or an ended record) and over a record that doesn't read; over a mark that doesn't count here for any
  reason but its age (never written over); and in a workspace that isn't evidently new: its own git repo, not
  shallow, not inside another repo, with no commit in it whose author or committer date is more than 24 hours old.
  For a setup really still under way that can't show it, Josh runs `setup-approval.mjs begin --josh` in a terminal
  of his own: it skips only the "evidently new" check (and writes over a mark past its 30 days), and refuses inside
  a Claude Code session. It counts only in a session Josh drives (never a hands-off run), only for the workspace's own
  app, only while `work/setup.md` exists and before any ticket work (any role's record, a plan, a current ticket or
  `MENDIX_TICKET` ends it), for at most 24 hours from its last `start`, and never after `end` (`start` then
  refuses). `gate.mjs developer` names it as `setup`. `end` makes `.claude/state/setup-approval.ended`, which `start` and the
  gate check first, so an end racing a start still wins; if it can't make it, it says the approval is NOT ended and to
  make that file by hand (or delete `.claude/state/setup-approval.json`), then check that `status` says closed.

Run them from the workspace root. On all 16 versions from 11.12.2 to 11.18.0 a run has opened the app, built, run it,
tested, and committed and pushed through git. The rest (layouts, scheduled events, private values, JSON mappings,
converting a flow, `commitVia: studio-pro`) wasn't part of those runs: `studio-pro-authoring/reference/tested-limits.md` says where each
was tried. Where it names no run on your version, check the result before relying on it.

- **Open, close, run:** `powershell -File <scripts>/open-app.ps1` (also starts the model
  service), `close-app.ps1`, `run-app.ps1 -Action start|stop`. `close-app.ps1` and `commit.mjs`, which closes Studio Pro too, can
  take over 5 minutes when a save is slow: give the command a time limit of 10 minutes.
  Studio Pro's error box "An error occurred while communicating with the debugger", which can come up as the app stops, is closed by
  `run-app.ps1`, `close-app.ps1` and `commit.mjs`, and said. A stop that fails over any other window says whether the app still listens, or that it isn't known when it was still starting.
- **A Windows firewall question on the screen:** `powershell -File <scripts>/windows-prompt.ps1 -Action check|rules|set-up`
  and `allow-windows-prompt.ps1`. `check` says whether one is open; the second presses Allow, only for Java or Node under
  Program Files; `rules` lists what
  Windows would still ask about; `set-up` stops those questions, once per machine, after Josh approves that exact list.
- **Layouts:** `node <scripts>/layout.mjs new|copy|add-placeholder|show …`. Up to 11.15 the connection can't
  read or write layouts at all; from 11.16 it can (the `mendix-layouts` skill).
- **Security:** `node <scripts>/security.mjs level|module-role|user-role|user-role-modules|page-access|show …`
  (`user-role-modules <UserRole> --add/--remove Mod.Role,...` changes an existing user role; proven on 11.12.2, 11.12.6, 11.15.0).
- **Java actions, theme order, constants, after-startup flow:**
  `node <scripts>/settings.mjs java-action|theme-order|config-constant|after-startup …`.
- **JSON structures and mappings:** `node <scripts>/json.mjs create|update|show <Module.Name> [sample.json]`, and
  `json.mjs mapping <Module.JSON_X> --import <Module.IMM_X> --export <Module.EMM_X>` (entities and mappings), on every
  version: the connection refuses mappings everywhere (the `ped_*` tools) and some refuse JSON structures too. See `integrations.md`.
- **Nanoflows:** on 11.18 the connection makes and changes them, and rules (`studio-pro-authoring/reference/studio-pro-11.18.md`). Before it:
  `node <scripts>/nanoflow.mjs new|show …` makes start → end only; anything more is
  `model.mjs create` with the activity JSON (copy the shape from an existing nanoflow with
  `show --json`). Converting a flow: `node <scripts>/convert.mjs <Module.Flow> microflow|nanoflow`.
- **Scheduled events** (`node <scripts>/jobs.mjs …`, proven through `mx check` on 11.12.2, 11.12.6 and 11.15.0, SPB-052, SPB-055):
  - `event-new <Module.Event> <Module.Microflow> <schedule> [--time-zone server|utc] [--overlap skip|delay]
    [--start <date-time>] [--doc "…"]`. It starts disabled (the Portal switches it on per environment) and on the
    app's scheduled-event time zone (`server`, Josh, SPB-052). The microflow must exist and take no parameters.
  - `<schedule>` is one of `--every-minutes N`, `--hourly N [--at-minute M]`, `--daily HH:MM`,
    `--weekly mon,wed,fri --at HH:MM`, `--monthly 1|last-friday --at HH:MM [--every-months N] [--month-offset K]`,
    `--yearly 12/31|9/first-monday --at HH:MM`. Every number is range-checked: `mx check` accepts a 25:00 event.
  - `event-set <Module.Event>` takes a new schedule and any of `--microflow`, `--time-zone`, `--overlap`, `--start`,
    `--doc`, `--enabled true|false`, `--excluded true|false`. `--start` is a date (midnight UTC) or a date-time with
    its zone (`2026-12-01T04:00:00Z`, `…T04:00-06:00`); one without a zone is refused.
  - `rename event <Module.Event> --to <NewName>` and `delete event <Module.Event>` run `restructure.mjs` plan and apply.
    Deleting an event also deletes its microflow when nothing else uses it (the usual restructure rule; listed).
    To put it in a folder: `restructure.mjs plan move <Module.Event> --to "<Module>/<Folder>"`, then apply.
  - Deleting a microflow an event runs deletes the event too, listed under SCHEDULED EVENTS DELETED (Josh, SPB-052);
    `--replace-with` points the event at the replacement. Renaming or moving the microflow repoints it.
- **Task queues** (`node <scripts>/jobs.mjs …`, proven through `mx check` on 11.12.2, 11.12.6 and 11.15.0, SPB-051, SPB-055):
  - `queue-new <Module.Q> [--parallel N|@Module.IntegerConst] [--cluster-wide true|false] [--doc "…"]`;
    `queue-set <Module.Q>` with the same flags plus `--excluded true|false`.
  - `queue-use <Module.Flow> --call <Module.Called> --queue <Module.Q>` puts that Call Microflow or Call Java
    Action on the queue; add `--retry fixed [--retries N --interval N]` or `--retry exponential [--retries N
    --initial N --max N]`, with `--unit seconds|minutes|hours`. `queue-off <Module.Flow> --call <Module.Called>`
    takes it off. When the flow calls the same thing twice it lists the activity ids; pick one with `--activity`.
    Only a microflow or Java action that **returns Nothing** can run on a queue (`mx check`: CE7033 for a microflow,
    CE7038 for a Java action), so `queue-use` refuses one that returns a value. A Call Java Action on a queue was
    proven on 11.12.6 (SPB-053) and 11.15.0 (SPB-092): with a fixed and an exponential retry, off again, and taken off by `delete queue`.
  - `rename queue <Module.Q> --to <NewName>` repoints every call on it. `delete queue <Module.Q>` takes every
    call off it, so they run the work right away (Josh, SPB-051); `--replace-with <Module.Q2>` moves them there
    instead. Both run `restructure.mjs` plan and apply, with its checks.
- **Private values** (a constant's value kept outside the model and git):
  `powershell -File <scripts>/private-value.ps1 -Constant <Module.Name> -ValueFile <path>`.
- **Delete, rename or move** a document, folder or module: `node <scripts>/restructure.mjs plan …`, then
  `apply --plan <file>` (`studio-pro-authoring/reference/scripts.md`, *Delete, rename and move*). It fixes
  what depended on it, error-checks the result and undoes itself if anything is left broken (exit 1); exit 3
  means kept but a check couldn't answer, so say which in the run's notes for Josh. Never delete with
  `model.mjs delete`, which leaves every caller broken.
- **Anything else in the model:** `node <scripts>/model.mjs list|get|by-name|create|ops`.
  Shapes: `ped_get_schema` over the connection gives each type's current schema. Operations:
  `setProperty`, `createElement` + `insertElement`, `removeElement {unitId, elementId}`.
- **Menu-only steps** (Update security, Update all widgets): no script yet. Park them with the
  exact menu path, unless the model shows a property you can set instead.
- **Error check:** `mx check` with Studio Pro closed is the one to trust; Studio Pro's pane misses
  things, and the connection can't check layouts.
