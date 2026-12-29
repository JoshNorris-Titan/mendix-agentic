# CLAUDE.md

Guidance for Claude Code working in this repository.

## What this is

The home of **Josh's agentic Mendix suite**: the tools, skills, hooks and workflow that let
Claude Code build in a Mendix app through Studio Pro (over its MCP connection and the no-person
Studio Pro tools), and the plan for getting that suite into every Mendix project Josh runs.

Two goals:

1. **The suite works on every project.** A ticket can run from plan to a pushed ticket branch
   with Josh's only stops being the Project Manager's page, the UI/UX Designer's page (when a screen changes), the plan and the final summary.
2. **One versioned suite, with per-project rules on top.** Every project points at the suite
   and picks up its updates when it is updated. Each project can still add its own rules,
   and those win over the suite's defaults where they conflict.

**Where things live.**

- The marketplace, `mendix-agentic`, holds two plugins: the suite in `plugins/mendix-agentic/`
  (every project turns it on) and the starter in `plugins/mendix-starter/` (new apps only; it
  needs the suite). Each has its own version in `.claude-plugin/plugin.json` and its own
  `CHANGELOG.md`. This repository is their source, not a Mendix workspace, so neither plugin is
  enabled here.
- `planning/` holds the plan (`PLAN.md`), the tickets, the review and evidence pages
  (`reviews/`), the research notes and the scripts that open the research apps in Studio Pro
  (`tools/`). It moved here from `C:\Users\Josh\code\_local\studio-pro-box` on 2026-11-03.
  That folder is now an archive of the cloud-box research: its box pages, `spikes/`
  and `box/` are there, and the old tickets are in that folder's git history.
- A project's own facts and rules are in its workspace: `.claude/mendix-project.json`
  (checkout, Studio Pro version, ports, `workflow.rules`, tests) and the
  project's own `CLAUDE.md` files.
- Every turn here is committed and pushed to GitHub in the background (`.claude/settings.json`).

**The projects**, in onboarding order: Titan Time, Brookfield, WebCoQuote, Ameristar Orion X, then DataConnect (2026-11-06; workspace `C:\Users\Josh\Mendix\DataConnect`), then Purchasing (2026-11-15; workspace `C:\Users\Josh\Mendix\Purchasing`).
Paths are in each project's `mendix-project.json`.

**Titan Time runs on `studio-box-1` (2026-12-09)**, the HP ProDesk reached over Tailscale (`ssh studio-box-1`,
user `josh52`, Workflow host `@studio-box-1`), at the same path, `C:\Users\Josh\Mendix\Titan Time`.
Studio Pro 11.12.6 opens it on port 7782 at sign-in (`Open Studio Pro (Titan Time)` task, which runs
`C:\Users\josh52\open-1112.ps1`). The throwaway on that box is on demand (`-App throwaway`, 7796).
That opener is `planning\tools\studio-box\open-1112.ps1`, copied to `C:\Users\josh52\open-1112.ps1` by
`planning\tools\studio-box\install.ps1` (re-run it after a change to the opener; it also gives both opener tasks a one-hour
limit). It opens the app through the launcher of the newest complete mendix-agentic suite installed for that workspace
(else the version its `mendix-project.json` names, else the newest installed; never this repository's checkout), with no
extra launch arguments, as the old opener did, though Titan Time now also gets the model service (127.0.0.1:8782, a new
token each launch) because its workspace has the `autonomous` block: it runs the suite's checks, takes
11.12.6's launch lock and port guard, opens beside any other 11.12.6 Studio Pro, closes none, and, from 2.35.0 (SPB-120),
removes a stale `.mpr.lock` a crash or power loss left. It switches 11.12.6's MCP server on if it is off (a failure there
only warns). The tasks send its output, errors included, to `C:\Users\josh52\open-1112.log` (SPB-144); a hand run logs
nothing. Installed on studio-box-2 on 2026-12-17; studio-box-1 still has the old opener until it pulls and runs
install.ps1.
The laptop's copy is a backup at `C:\Users\Josh\Mendix\Titan Time.moved-2026-12-09`; don't work in it.

**Ameristar Orion X runs on `studio-box-1` too (2026-12-09)**, at the same path,
`C:\Users\Josh\Mendix\Ameristar Orion X` (Workflow `Ameristar Orion X @studio-box-1`). Studio Pro 11.15.0
opens it on demand on port 7790 (`Open Studio Pro (Ameristar)` task, `C:\Users\josh52\openaox.ps1`). It
shares 11.15's one port setting with Talon Scheduler (7791). The box's own openers (`openaox.ps1`, `opentalon.ps1`)
refuse while any 11.15 is open; the suite's launchers and session start open it beside Talon, since 11.15.0 runs
side by side (SPB-093).
Its sessions from all three accounts are in the box's titan history. The laptop's copy is a backup at
`C:\Users\Josh\Mendix\Ameristar Orion X.moved-2026-12-09`; don't work in it.

**Talon Scheduler runs on `studio-box-1` too (2026-12-09)**, at the same path,
`C:\Users\Josh\Mendix\Talon Scheduler` (Workflow `Talon Scheduler @studio-box-1`). Studio Pro 11.15.0 opens
it on demand on port 7791 with `--enable-automation-mode` (`Open Studio Pro (Talon)` task,
`C:\Users\josh52\opentalon.ps1`, which refuses while any 11.15 is open, though the suite's launchers don't; `Close Studio Pro (Talon)` closes it). The laptop forwards its app,
review pages and optimizer as `localhost:18081`, `18812` and `18000` (the Workflow app's `hosts.json` `ports`
list; `18810` now reaches Ameristar's review pages on 8810). Its talon-px documents and POC moved to the
same paths under `C:\Users\Josh\Documents\Titan`. The laptop's copy is a backup at
`C:\Users\Josh\Mendix\Talon Scheduler.moved-2026-12-09`; don't work in it.

**`studio-box-2` is a full copy of `studio-box-1` (2026-12-16).** A second HP ProDesk (`ssh studio-box-2`, Tailscale
100.119.77.82, user `josh52`, Workflow host `@studio-box-2`) with every project above at the same paths, the same
Studio Pro versions and MCP ports, the same opener and close tasks, and the same scripts in `C:\Users\josh52`. Titan Time
opens at sign-in on 7782 there too. `studio-box` was renamed `studio-box-1` the same day. Both boxes push to the same
repos and the Stop hook only pushes (it never pulls), so work on a project on one box at a time, and pull before
switching boxes. The laptop forwards box 2's ports at +20000 (`localhost:28080`, `27796`, `28081`, `28810`, `28812`, `28000`).

**The cloud box is not a goal right now.** Don't propose box, cloud-trial or purchase work
unless Josh brings it back.

The workflow is copied from `C:\Users\Josh\Desktop\norris-family-and-friends` (by way of
`efird-bean`) and works the same way. When in doubt about a process question, read that
project's `PLAN.md` and `CLAUDE.md`.

## Work through tickets

Three skills drive the loop. They sit in `.claude/skills/` and read `planning/`; run them from
the repository root. Use them rather than editing ticket files by eye:

- **`now`**: "what should I work on", "what's next", "where did I leave off", or "take
  the next ticket". Resumes what's in progress or picks the top of the ready queue.
- **`finish`**: "I'm done with SPB-0XX", "mark it done", "close that ticket". Runs the
  close-out review before marking anything done. Never mark a ticket done without it.
- **`ticket`**: everything else. Open a ticket, file a bug, change a field, list by a
  filter Josh names.

Before starting work, find or create the ticket it belongs to. Move it to `in-progress`
when starting and tick acceptance criteria as they become true. `ticket.js` refuses to
mark a ticket `done` with unticked boxes.

**`planning/inbox.md` is Josh's parking list.** He jots changes there to batch later. Don't act on, ticket or edit it unless he asks; when he does, turn the whole list into tickets at once.

**When Josh isn't sure, file a ticket.** A "not sure" or "ticket it" becomes a decision
ticket (usually a `spike`) with its trigger named in Context, and work carries on.

**The Project Manager's summary goes in a local page, every time.** When a session starts work on a ticket, it
runs the `project-manager` skill (once `gate-1`) and puts that summary on a local `.html` page in `planning/reviews/`
with any open questions answerable on it (radio options with the recommended one preselected,
a "Not sure, ticket it" option, a free-text box, and one "Copy answers" button). Open it in the
browser, give the path, and wait for approval.

## Rules for suite changes

- **A suite change ships as a plugin release.** Bump the version in `plugin.json`, add a
  `CHANGELOG.md` entry that says what a project gets and anything it must do, and run the
  plugin's tests. A project never carries a private copy of a suite file; if a project needs
  something different, it becomes a project rule or a setting in `mendix-project.json`, or
  the suite grows a switch for it.
- **Every release moves the `release` branch.** Projects install from `release`, not `main`,
  so a release isn't out until it's pushed:
  `git push origin 'mendix-agentic--v<version>^{commit}:refs/heads/release'` (after `main`,
  before the tag; full steps under *Releasing* in `plugins/mendix-agentic/README.md`). Check with
  `git ls-remote origin refs/heads/release`; it must match the new tag's commit. 2.14.0 and 2.15.0
  shipped without this and sat unreleased until 2026-11-18.
- **Project rules stay in the project.** Don't write one project's rules into the suite.
  If two projects need the same rule, that's the signal to move it into the suite.
- **Proving a change on a project uses a copy, never the real checkout's branch history.**
  Tests and spikes use the throwaway app, or a proof copy of the project
  (as with `tt-proof` and `wq-proof`). Name a proof copy's workspace folder with `-proof` (or `throwaway`) in it:
  the suite then doesn't trust it in Claude Code unless its `mendix-project.json` sets `"trustWorkspace": true`
  (SPB-115; `workspace-doctor.mjs` shows which). The throwaway is `~\Mendix\spb-throwaway` in the Windows
  user's own folder: `C:\Users\Josh\Mendix\spb-throwaway` on the laptop, `C:\Users\josh52\Mendix\spb-throwaway`
  on `studio-box-1` (apps.json writes it `~/Mendix/...`, which `open-app.ps1` and the prove scripts resolve per
  machine, SPB-100) (Studio Pro 11.12.6, MCP port 7796). It shares 11.12.6's one port setting with Brookfield
  (7795), so open either one with `powershell -File planning\tools\open-app.ps1 -App throwaway|brookfield`.
  It opens beside another 11.12.6 Studio Pro (side by side since SPB-093), sets the port (backing up `Settings.sqlite` first), and
  confirms the lock file and MCP. Its checks are the suite's (SPB-094): `launch-core.ps1` Get-OpenProblems (the app
  already open, a Studio Pro whose version can't be read, the app's model token served by another Studio Pro, another
  Studio Pro of the same version open unless that version runs side by side) and `launch.mjs` machineProblems (the
  MCP port already listening, less than 1.5 GB of memory free), run before and again inside the version's launch
  lock. On a side-by-side version (all 16 from 11.12.2 to 11.18.0; the suite's table, `lib/studio-pro-versions.mjs`, is the list) it opens beside another of the version with the port guard on, then proves the
  port is the new Studio Pro's and the others kept theirs. It doesn't make the suite's workspace checks (branch,
  saved-by version).
  A copied checkout must keep a git remote: point it at a local bare repo
  (`git init --bare <copy>-remote.git`, then `git remote add origin <that path>`, or `set-url` if origin exists), never the
  team server. Without one, 11.15 shows "Oops: Unable to find 'system' property" and every MCP
  call returns 400 (SPB-023). Push `refs/notes/mx_metadata` from the source to that bare remote too
  (`git fetch <source> refs/notes/mx_metadata:refs/notes/mx_metadata`, then push it), or Studio Pro's fetch
  fails and its commit times out (SPB-072).

**Before `done`, verify with evidence.** Move the ticket to `in-review` and record the
evidence for each criterion in its Notes: a command run and its output, a screenshot path.
When there's a diff, the review runs in a fresh subagent with none of this session's
context. When the result is something Josh needs to see, the evidence goes on a local page
for his approval.

**Keep the pages true.** When a ticket's findings change what the suite can do, update
`planning/research-notes.md` (then run `node planning/tools/build-research-notes.mjs` to
regenerate `planning/research-notes.html`) and the plugin's own docs (`studio-pro-authoring`, `README.md`,
`docs/starter-decisions.md`).
