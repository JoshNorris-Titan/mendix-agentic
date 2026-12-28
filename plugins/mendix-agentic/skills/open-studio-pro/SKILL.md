---
name: open-studio-pro
description: Open this workspace's checkout in Studio Pro on its own MCP port, from .claude/mendix-project.json, so its Studio Pro connection can serve a session. Checks first and refuses on a model saved by another Studio Pro version, a port already taken, too little free memory, the app already open, or another Studio Pro of the same version open (except on the versions where that is proven, where two run side by side, one launch at a time); warns on the wrong branch; backs up Studio Pro's settings before setting the port; confirms the launch through the app's lock file and waits for the connection. Works without hands-off mode. Use when Josh says "/open-studio-pro", "open Studio Pro", "open the app", "launch Studio Pro", "start Studio Pro for this project", or when the mendix connection refuses because Studio Pro isn't running on it.
---

# Open Studio Pro

One launcher for every project. Everything it needs is in the workspace's
`.claude/mendix-project.json`: `checkout` (and `mpr`), `studioProVersion` and `mcpPort`. Studio Pro is
taken from Mendix's default folder (`C:/Program Files/Mendix/<studioProVersion>`), the checkout should be on
`main` (or a ticket branch), and a launch needs 1.5 GB free and adds no extra arguments. It needs no `autonomous`
block, and it never takes a hands-off run's `autonomous.studioProArgs`: those are for runs.

**Never hand-roll the launch** (`Start-Process studiopro.exe <app>.mpr`). It skips the checks below,
and those are the things that go wrong.

## 1. Dry run first

From the workspace (or pass `-Workspace <dir>`):

```powershell
powershell -NoProfile -File "<this skill>/scripts/open-studio-pro.ps1" -WhatIf
```

It runs every check, prints what it found, and either lists what it would do or every reason it
won't launch. It writes and starts nothing. Give Josh its output.

## 2. What stops a launch

- **The model was saved by another Studio Pro version.** The `.mpr` records the version that last
  saved it. A model saved by an older version would be upgraded for everyone who pulls it; a
  newer one can't be opened at all. Don't work around it: an upgrade is its own piece of work.
- **The app is already open.** If it's open in another Studio Pro version, Josh closes it there
  **without saving**: saving converts the model to that version.
- **The app's `.mpr.lock` can't be explained.** A lock left by a crash is no refusal: when it names a process that isn't
  running, or one that isn't Studio Pro (Windows reuses process numbers), or it is empty or all zero bytes (what a power
  loss leaves), the launch prints `stale lock: removed ...` and deletes it before starting, because Studio Pro 11.12.6 can
  stop on it with "Oops! Access is denied" (SPB-120). When it can't be told (the file is unreadable or names no process,
  or a running Studio Pro of any version names an `.mpr` of this file name, by a full, relative or short path, or hides
  which app it has), the launch refuses and deletes nothing. Windows' process list is asked up to 7 times, about 30 s,
  before a launch refuses because it can't be read. Close that Studio Pro; only if none has the app open,
  delete the file and launch again.
- **Another Studio Pro of the same version is open.** Every Studio Pro of one version shares a
  single MCP port setting, and a running one writes its settings back when it closes. Josh closes
  it first. (A Studio Pro whose version can't be read, one run elevated or as another user, stops it
  too, on every version; close it, or launch from an elevated PowerShell, which can read it. Since SPB-206 a launch
  from an elevated session, such as an agent's on the studio boxes, starts Studio Pro at normal level through a one-off
  Task Scheduler task, so it doesn't block a normal-level launcher like the boxes' sign-in opener, unless it fell back to
  an elevated start, which it warns about: when this user has no session on the machine (signed in over SSH only), the
  task can't be made or started, a `%` is in the program, arguments or folder, or the task doesn't run within 30 s.) **Not on 11.12.2 to 11.18.0, every version with a row of its own** (`scripts/launch.mjs` `SIDE_BY_SIDE_VERSIONS`): there two apps open
  side by side, each on its own `mcpPort`. On 11.12.6, 11.15.0 and 11.17.0 (SPB-093, SPB-049) either of the two was closed with the other still answering, and a
  running Studio Pro was shown to read the port only as it starts and never follow a later write. On all 16
  this launcher opened a second test app beside the first and refused a third on a taken port, and either was closed with the other still
  answering as itself (SPB-261). Every other version keeps this refusal until a run has shown it. Two workspaces on one version need different `mcpPort`s; the listening-port check
  below catches a clash while the other is open.
- **The port is already listening.** A Studio Pro started on a taken port doesn't serve on it:
  up to 11.12 it serves nothing, and from 11.13 it picks another free port by itself, says Mendix's 11.13.0 release note (not seen here, SPB-260), while the
  project's port still answers for whatever holds it. The holder is usually a Studio Pro of another version, or one left running.
- **Less than 1.5 GB of free memory.** Josh closes browsers or another app. Don't
  close anything for him.

A checkout on another branch than `branch` only warns; say so to Josh before the launch.

**Side by side, the known cost.** A Studio Pro writes its whole settings row for the version back
when it closes, and when Preferences is closed with OK, from its own copy taken at start-up. So a
preference Josh changes in one 11.17 Studio Pro can be undone when the other one closes later, and
the row's port (and each app's run-configuration entry) ends up as the last writer left it. That
only matters to the next launch, and every launch sets the port again (a hands-off run sets its run
configuration again too).

## 3. The launch

When the dry run is clean, Josh runs the same command without `-WhatIf` (or asks for it to be
run). It takes the version's launch lock (`%LOCALAPPDATA%\Mendix\launch-<version>.lock`, held
open from the port write until the new Studio Pro answers, so two launches on one version run one
after the other; a second one waits up to 30 minutes, since a launch can hold it for its lock wait, MCP wait and
port checks, about 26 minutes at the longest, or 2 under the input lock, and says so),
runs every check again inside it (the app open, the port taken, the model service's token in use by
another checkout of the app on a side-by-side version), backs up
`%LOCALAPPDATA%\Mendix\Settings.sqlite` to `settings-backups\` beside it, sets that version's MCP
port, starts Studio Pro, waits for the app's `.mpr.lock` to name the new Studio Pro (up to 10 minutes from the start, or
the project's `launch.lockWaitMinutes`, 1 to 15; it says how long the lock took, and a timeout says whether the Studio
Pro it started is still running; one it started that stops ends the wait 30 s later. Known limit: a handover from the
started process to another with a gap over 30 s reads as a crash, and the launch fails while the new Studio Pro may
still open the app: close it and launch again), then waits for
the MCP server to answer with the app open. On a side-by-side version a port guard
(`hold-mcp-port.mjs`) runs from the port write until the new Studio Pro listens, putting the port
back whenever another open Studio Pro of the version writes its row over it (one that has just
started saves its row within about a minute; without the guard the new one came up on the other's
port and served nothing); each put-back is a `guard: put back` line. The guard also stops when the
launcher's process is gone and at the launch's own time limit, and the launcher stops it however the
launch ends. It then proves the port is the new Studio Pro's own (`WRONG:` if not, `UNPROVEN:` when
Windows' listener table can't be read; both exit 1, so don't write through it until `which-app.mjs`
says PROVEN) and that every other Studio Pro of the version still serves the port it served before
(`MOVED` if not: that one's session has lost its connection; a `NOTE` when it couldn't be checked).

**Known limit of the guard.** It looks every half second, so another Studio Pro's write-back in the
last half second before the new one reads its port can still win. Nothing prevents that; the checks
after the launch (`mcp:` not answering, `WRONG:`) catch it, and launching again fixes it.

**Two workspaces on one side-by-side version need different `mcpPort`s.** The dry run and the launch
warn when another workspace whose app Studio Pro of the version has opened on this machine has the
same `mcpPort`; while that one is open, the "port already listening" check refuses.

**The model service comes on too** for a project with `autonomous.app` and `autonomous.modelPort`
(suite 2.21.0): a fresh token in `%LOCALAPPDATA%\mendix-agentic\<app>.model-token` and Studio Pro's
`--web-server-*` start-up switches, nothing else (no automation mode). That lets a session Josh drives
run the scripts that write through it (task queues, scheduled events, layouts, security), on his
approvals of the work and the plan (`autonomous/reference/tools.md`). A Studio Pro opened another way has no model
service; a taken model port only warns.

## 4. After the launch

A session started before the launch connects when it searches for the mendix tools: run ToolSearch
(query `mendix`) and carry on, without asking Josh for anything (Claude Code 2.1.326, SPB-035). If no mendix
tools come back, wait 30 seconds and search once more; only if they still don't come back, ask him to reconnect
with `/mcp`. Then prove the connection serves this app before writing (`studio-pro-authoring`'s
`which-app.mjs`).

**When Studio Pro is open but the MCP server doesn't answer.** The server can start and then be
disposed a few seconds later, while Preferences still shows the port. Only Studio Pro's log shows
it: `%LOCALAPPDATA%\Mendix\log\<version>\log.txt`, a last `MCP server started` line followed by
`error accepting connection: Cannot access a disposed object`. The launcher prints the command
that shows those lines. The fix: in that Studio Pro, Preferences > AI > MCP Server, switch it off
and on again and watch for a fresh `MCP server started` line; or close Studio Pro and launch
again. The log is one file per version, shared by every Studio Pro of it, and its lines carry no
process id: with two Studio Pros of one version open, only `MCP server started on port <n>` says which one a
line is about (SPB-049).

**A session opens it when its work needs it (SPB-107).** Session start (`hooks/open-on-start.mjs`, on new, resumed,
cleared and compacted sessions) only checks whether the app answers on `mcpPort`. When it doesn't, the session is told
so and given `open-on-start.mjs --launch` (this launcher, with a lock so only one runs), to run as a background command
once the work needs the app: a model read or write, running the app, an answer only the live app has. It starts the
launch as soon as that is clear (a summary that needs the model read, an approved plan that changes it), not for
planning, docs or git. Nothing is started at session start. As a safety net, a ToolSearch for the mendix tools that
finds none while the app is closed tells the session the same thing (`open-on-start.mjs --need`, a PostToolUse hook).
The launcher's checks run inside the launch: a refusal prints its `REFUSE` lines and nothing is closed or started.
When the launch ends with `Open.` the session loads the mendix tools with ToolSearch itself; `/mcp` is only the
fallback if none come back. Nobody is at the keyboard for that background launch, so it holds the machine-wide
input lock shared with studio-agentic (`scripts/locked-launch.mjs`): while another agent is using the
mouse and keyboard, it opens nothing and says so, and this skill opens the app once that agent has finished.
Running this skill yourself doesn't take the lock: you are the one at the keyboard.

A hands-off run opens Studio Pro through `autonomous/scripts/open-app.ps1`, which takes the same
steps (`scripts/launch-core.ps1`, `scripts/launch.mjs`) with the run's own arguments.

## 5. When Studio Pro stops answering (new-app setup only)

`scripts/revive.mjs` (`node revive.mjs [--workspace <dir>] [--dry-run] [--model-service] [--no-force]`) checks that this app's Studio Pro
still answers on its port, and prints `answering` at once if it does. It tries 3 times, 20 s apart, so a busy
or still-loading Studio Pro isn't taken for a hung one. If none of the tries answers, it first checks the app
could be opened again (the launch checks; no other Studio Pro of the version, except on a side-by-side version, `SIDE_BY_SIDE_VERSIONS`; the app not open in another
version; the port held by nothing but this Studio Pro); any refusal stops it there with nothing closed. Then it
asks that one Studio Pro to close: the app's `.mpr.lock` pid, of the project's version, with this `.mpr` or no
`.mpr` on its command line, so a Studio Pro Josh opened from the Start menu counts and one on another app never
does. When Studio Pro asks whether to save a document, it answers Save, never Discard, names the document, and gives
the save until 4 minutes from the start of the close (SPB-303; the same code as `close-app.ps1`). Its Crash Report box is closed on the way, unsent (SPB-306), and so is its error box about the debugger (SPB-325; not with `--no-force`, which only names it). **A forced stop happens only
when Studio Pro doesn't answer**: its main window took no message for 60 s, up to the moment of the stop, so a
busy save isn't taken for a hang. **One that answers is never force-stopped.** Still open after 60 s, or when a save's time is
up, it is left as it is, nothing is reopened, and it exits 1: it names the window that holds it with its text (an unknown
question, a save question that was open before, the error of a save that failed), or says it is still open and still
answers, and what to do. One exception: a process still running whose windows have all gone. Nothing in it can be answered, so it
is force-stopped, and the message says that is why. A Studio Pro in another Windows session than the one this runs in (over ssh, say)
is never asked or stopped, since its windows can't be seen from there: it says to run this in that session. One whose windows were never
seen is left open too.
Once it is closed, it opens the app again on the same port: through
`open-studio-pro.ps1`, or in a hands-off run through `autonomous/scripts/open-app.ps1` with the run's arguments.
Both steps hold the machine-wide input lock: while another agent holds it, nothing is closed or opened and it
exits 1. Outside hands-off runs the close and the reopen are one step under one hold of the lock; in a hands-off run
the lock is let go between them, so another agent taking it then leaves Studio Pro closed (a known limit).
A running session's connection picks it up by itself, so no `/mcp` is needed. It usually takes a few minutes, but with
every wait at its limit about 48 minutes (52 with `--model-service`; a hands-off run's own close adds 5, about 57.5 with both; `reviveWorstCaseS` in `revive.mjs`), so run it as a background command and wait for it to finish; don't cut it short.

**It force-stops a Studio Pro that doesn't answer or has no window left, and any unsaved edit in that one is lost** (it says
so; never with `--no-force`). Only the starter's setup of a new app
runs it on its own: its model-structure step runs it after every module creation; its workspace check 3 runs it once
with `--model-service` before Sitting A; on resume new-mendix-project runs `--model-service --dry-run`, and for real
only while Sitting A isn't handed out yet; and its final pass runs `--model-service --dry-run`, then, once Josh has
confirmed his work is saved, `--model-service --no-force` (SPB-097). In any other project, or
any other step, run it only when Josh asks; otherwise tell him Studio Pro isn't answering and stop.

**`--model-service` (the starter's setup, SPB-097).** Answering then also means the model service answers
(`autonomous.app` and `autonomous.modelPort`, the token the suite's launch wrote, a list of modules read with it). The
Studio Pro Josh opened himself at a new app's kickoff has no model service, so when MCP answers but the model service
doesn't, it is closed and reopened the same way, which starts the service. Exit 2 when the workspace has no
model-service settings. The starter's workspace step runs it once, before Sitting A, while nobody is working in that
Studio Pro. It is asked 3 times, 20 s apart, like MCP, and Studio Pro is closed only when the app check (lock and port)
proves it is this app's.

**`--no-force` (the starter's final pass).** Close politely only, and answer nothing, the save prompt included: a Studio
Pro still open after 20 s (a save prompt, or someone still in it) is left as it is, nothing is reopened,
and it says to hand it to Josh (exit 1). The error box about the debugger isn't closed either, but it is named. Use it
whenever Josh may have been working in that Studio Pro, after he has confirmed it is saved. What it prints then is
"studiopro pid <pid> didn't close when asked (a save prompt, or someone still working in it); nothing was
force-stopped or reopened. Hand it to Josh: answer Studio Pro's save prompt (Discard closes it; with no prompt
showing, close it by hand), then run this again" (`NOT-CLOSED` is
only the close step's internal marker; nobody sees it). The cause is usually Studio Pro's own save prompt, with the
close it asked for still pending behind it, so Josh answers that prompt. Discard closed Studio Pro by itself (proven on
11.12.6, SPB-097); Save does too (seen on 11.17.0, SPB-303); Cancel leaves it open. If no prompt is showing, Josh finishes
what's open in Studio Pro and closes it himself. Then run it again; if Studio Pro is still open, it says so again and
it goes back to Josh.
