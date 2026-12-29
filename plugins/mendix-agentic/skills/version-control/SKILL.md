---
name: version-control
description: Commit, push, pull, switch branch or create a branch in the project's Mendix checkout. A commit, push or pull needs no ask; a switch or new branch only when Josh asks for it in his message. Commit, push and pull press Studio Pro's own Version Control buttons, so the commit carries Studio Pro's metadata like one Josh makes himself. Switching and creating branches happen with Studio Pro closed. A hook refuses a switch or new branch his latest message doesn't ask for; that message is the go-ahead, with no confirm box. Use when Josh says "commit", "commit and push", "push it", "pull", "update from the server", "switch to branch X", "make a branch for this" in a Mendix workspace. Also use it to commit, push or pull when the work calls for it: those need no ask.
---

# Version control in the Mendix checkout

Git in the checkout only looks: Claude never commits, pushes, pulls or changes branch there with plain git. The
suite doesn't refuse a plain `git commit` or `git push` (where the project allows the shell tools outright it runs
without a prompt), so this rule and the project's own `CLAUDE.md` are what hold. This skill is the one way in:

```
cd "<workspace>" && node "<suite>/skills/version-control/scripts/vc.mjs" <step> [...]
```

Run it in the session's own workspace (the folder with `.claude/mendix-project.json`): the hook's pass belongs to
the workspace the command runs in, and a session in a workspace may run version control only there.

**On Studio Pro 11.15.0 to 11.18.0, the versions it is proven on (`lib/studio-pro-versions.mjs`), commit and push by calling Studio Pro directly (SPB-153).** Call the
connection's `execute_handler` with `{ "name": "vc_commit", "payload": { "message": "<KEY>: <what changed>" } }`,
then `{ "name": "vc_push", "payload": {} }`. A commit doesn't push. Before each call the guard runs `vc.mjs`'s
checks (a commit's can take a minute, since the whole app is checked for errors, and longer after a suite script changed an open document): the message (no dash first, nothing `outward.forbid` bans), the branch Josh's message names, no agent files
among the changes, the branch on the server and the server reachable, the server not ahead, something to push,
Studio Pro's sign-in box, and, before a commit, that the app has no errors. A failed check is a deny with the reason, and nothing is sent. After each call the suite
reads git and says whether the commit was made and whether the push reached the server, also when the call ran out of time, and what
held it; tell Josh that. When the
server has newer work, the deny says to use `vc.mjs commit` / `vc.mjs pull`, which combine through Studio Pro.
Pull, switch and new branch have no direct call: they always go through `vc.mjs`, as does every other version. A hands-off
run keeps its `commit.mjs`, and a subagent doesn't commit.

| When | Step | Needs |
| --- | --- | --- |
| work is ready to commit (no ask needed) | `commit -m "<message>"`: Studio Pro's Commit, then Commit and Push | Studio Pro open on the checkout, the branch on the server |
| commit while the server is ahead | `commit -m "<message>"`: Commit and combine (rebase, or merge if he says so), then push | as above |
| commits made but not pushed (no ask needed) | `push`: Studio Pro's Push | Studio Pro open |
| the server has newer work (no ask needed) | `pull`: Studio Pro's Pull. Never pushes | Studio Pro open |
| pull with uncommitted changes | `pull`: Commit locally first (not pushed), then Pull and combine | Studio Pro open |
| pull with commits on both sides | `pull`: Pull, combine (rebase, or merge if he says so); the result stays here, not pushed | Studio Pro open |
| "switch to X" | `switch X` | Studio Pro closed, nothing uncommitted |
| "make a branch X" | `branch X`: creates X from the current branch, publishes it, switches to it | Studio Pro closed, nothing uncommitted |

- **Commit, push and pull need no ask.** Commit (and push) finished work when it is time to, after its review and
  checks; push commits that didn't reach the server; pull the server's newer work when the work needs it. Josh
  undoes one he didn't want. None of them spends his asks. A pull changes the model Studio Pro has open, so say
  when you pull. Helper agents and hands-off runs don't use this skill.
- **Switch and new branch: only the step he asked for.** The `guard-vc` hook reads his latest message
  and refuses a switch or new branch it doesn't ask for. When it allows one, his message is the
  go-ahead: run it straight away, with no confirm box (the Yes/No box was taken out). The branch (or its last
  part) has to be in his message. One message allows each step once: to do a step again, ask him.
- **Give each `vc.mjs` command 10 minutes** (`timeout: 600000`). A commit first waits for the model's files and checks the whole app for errors, which
  can outlast the shell's own 2 minutes. If one is cut off all the same, read `git log` and the server before anything else, and never just run it again.
- **Every step:** `vc.mjs` prints what it's doing (project, branch, step, commit message); tell him that and how it
  ended. One step per command, run as
  `cd "<workspace>" && node "<suite>/skills/version-control/scripts/vc.mjs" <step> …` exactly: the hook's one-use
  pass is what lets `vc.mjs` run, so any other spelling of the path does nothing.
- **A failed step that changed nothing can run again.** When a step fails and nothing moved (no commit, nothing
  reached the server, no rebase or merge left open, no clash backed out, the branch where it was), put right what
  stopped it (say, stop the local app) and run it again; for a switch or new branch his ask still stands. When it
  got part way, when Studio Pro's Commit window closed with no commit (which is what his Cancel looks like),
  or when the failure may not be over (a window still open, a wait that ran out), don't run it again: tell him
  what happened.
- **A branch he names must be the one checked out.** Commit, push and pull act on the current branch only. If his
  message names another ("commit to main" while on a ticket branch), `vc.mjs` refuses: tell him which branch the
  checkout is on; switching is its own step.
- **The commit message:** his words if he gave them; otherwise the ticket key first, then a plain line
  about what changed in the app. The project's `outward.forbid` words are refused; a project's own
  rules on outward wording (no mention of tooling or Claude) apply too.
- **No agent files ship.** Studio Pro's Commit takes every change on disk, so a commit is refused while an
  agent file (CLAUDE.md, .claude, .mcp.json, .ai-context …) is among the checkout's changes, unless the
  project keeps it there (`keepInCheckout`).
- **Commit pushes too.** Studio Pro's Commit and Push is one button. Say so when you tell him what it did.
- **When the server has moved on**, Studio Pro has to combine its work with Josh's: a `commit` while the server
  is ahead, or a `pull` with commits on both sides. That needs no ask either. It's a rebase unless his latest
  message is about version control and says "merge" (and not "rebase"), so "merge the two pages" isn't one; the guard puts the choice in its pass,
  never a flag. `vc.mjs` prints the round and the choice. A `commit` then combines and pushes, and `vc.mjs` checks
  the branch is level with the server. A `pull` combines and **never pushes**: the result waits here, and `vc.mjs`
  says how many commits wait for a `push`.
- **A clash** (both sides changed the same thing): Studio Pro's combine is aborted, the files are as they
  were, nothing is pushed, and the clashing files are named. A commit the step made stays as a local commit:
  never commit it again. Tell Josh; he settles a clash in Studio Pro (Pull, pick, resolve, push).
- **A pull commits uncommitted changes locally first** when the server has new work and tracked files have changed
  (Studio Pro won't pull over them; untracked files alone don't start it, but once it starts Studio Pro's commit
  takes them too): Studio Pro's Commit locally, with the message "<ticket key from the branch> local changes saved before
  pull", nothing pushed, then the pull and combine. The same checks as a commit apply first (no agent files,
  `outward.forbid`). If this Studio Pro has no Commit locally, nothing is committed and the pull doesn't run: tell
  Josh. With nothing new on the server, a pull does nothing at all. Say in your report that the changes were
  committed locally and are not pushed.
- **His "don't push" still counts.** The guard no longer stops a push or pull, so if Josh says to hold off, or
  declines the prompt for one, don't run it until he says otherwise.
  If a refusal says a rebase or merge is STILL OPEN, do nothing else in the checkout; Josh settles it in Studio Pro.
- **A commit-and-combine that stops short** (SPB-294) says which of these it was, within seconds or, where it tries
  again itself, a few minutes at most. Each leaves the work safe:
  - "The work is combined here ..., not pushed": Studio Pro closed its window without pushing (it does that while it
    cleans its git store) and pushing with its own Push wasn't safe or didn't work. Run `push`; if the server is ahead,
    `pull` first. Never commit again. When the second push works, the step simply succeeds and says so.
    "Not pushed" is the server's own answer. When it couldn't be asked, the step says it couldn't tell: run `push` when
    the server answers. A slow server is waited for: up to a minute without a word from it, and asked twice.
  - However Studio Pro's step ended, `commit` reads git at the end and exits 0 only when all of this is proven: this run
    made the commit, on the branch it began on; the server has it; none of its files was left out of it; no window
    of the step is left open in Studio Pro. Two things don't stop it and are said after the rest: a file changed again since the
    commit, and windows that couldn't be looked at (look at Studio Pro before the next step). A step that failed can so end as "committed and pushed" (nothing to run), and one that
    "succeeded" can end as `REFUSED`, which says what is true, what isn't and what couldn't be told. Do what it says; when
    it says to read git log and tell Josh, run no commit or push first.
  - "NOT-COMBINED": the commit is here; nothing was combined or pushed. Run `pull`, then `push`. (When Studio Pro makes the commit
    and never begins the rebase, the step first tries its Pull by itself, after 20 s; SPB-312.)
  - "UNSAVED": Studio Pro asked to save changes first and was answered Cancel; the step (commit, combine, push or
    pull) didn't go ahead, and what was already done is said. Run the save command it gives, then what it says after it (the step again, or a push when the commit is already made).
  - "a lock file stops git (<file>)": another git is at work in the checkout, or one was stopped. Nothing is deleted for
    it. Wait and run the step again; still there with no git running, tell Josh.
  - An abort after a clash that failed on git's lock is pressed again, three times at most, before it says STILL OPEN.
- **Only through `vc.mjs`.** Running Studio Pro's scripts (`sp-merge.ps1`, `sp-commit.ps1`) yourself is
  refused outside a hands-off run.
- **Studio Pro open or closed:** ask Josh to open or close it (`open-studio-pro` opens it). Don't kill
  Studio Pro to make a step possible.
- **`DISCONNECTED`** means the Windows session Studio Pro runs in has no desktop (Remote Desktop was closed or
  dropped), so its menus can't open. Nothing was done. Tell Josh to connect to that machine and stay connected, then
  run the step again. Never get round it yourself (`tscon`, a saved password, a restart). On 11.15.0 to 11.18.0 a commit or push
  over the connection isn't checked for this; a pull, or either of them when the server is ahead, is.
- **`BLOCKED-BY-PROMPT`** means a Windows question is open on that machine's screen, so Studio Pro can't be
  driven. The blocked step did nothing; an earlier one (a pull's local commit) may have, and the message says so. If the line gives a command (the question is about Java or Node), run it, then the step
  again; otherwise tell Josh what it says and wait. Never press or close it any other way.
- **A Sign In box** means Studio Pro has no saved sign-in for the server: only Josh can answer it, once,
  with "Keep me signed in". The step cancels it, and, before anything is done, the windows Studio Pro opens after
  it anyway (the Commit window, the step's own); once a step is under way only the box, never Studio Pro's own
  windows. Studio Pro may carry on after the cancel (on 11.12.2 and 11.17 a push, pull, rebase and commit all
  landed against a local remote), so `vc.mjs` then waits for git to settle (about 60 s, more with a slow server), looks again at Studio Pro's open windows, and says what git shows,
  naming any window of Studio Pro's still open: **"PUSHED / PULLED / COMMITTED ... after the sign-in box was
  cancelled"** means it happened (not a failure: don't run it again); with **"But Studio Pro's ... window ... Josh
  closes it"** it happened but left a window open (exit 1): tell Josh, and run nothing else until he has closed it;
  "COMMITTED ... but NOT pushed" means run `push` (pull first if the server is ahead), never commit again;
  **"nothing was pushed / pulled / committed"** means git shows nothing done and the box came before the step began;
  **"nothing has been ... yet"** means the step had started and Studio Pro may still finish it: never run it again,
  tell Josh; anything it isn't sure of says to read `git log` again: do that and tell Josh before any retry. The sign-in is kept per Studio Pro
  version, so Josh signs in once in each version he uses. If a window couldn't be closed, it says it may be
  still open: Josh presses Cancel there. On 11.15.0 to 11.18.0, where the commit and push go through
  Studio Pro's connection, `vc.mjs` looks for the box first (read-only, never clicking it): a box already
  showing is refused with "answer Studio Pro's sign-in box first", sending nothing; tell Josh. A box the
  commit or push itself raises (the first one for this Windows user and Studio Pro version) can't be seen beforehand: it is cancelled
  within seconds (while another agent holds the mouse and keyboard lock, only once that is free), nothing entered, and the step then ends by itself. The answer names it: tell Josh to sign in once. If the step
  timed out all the same it may still land, so never run it again. If the commit was made, only the push is missing: once he has
  signed in, run `push`, never commit twice. (A box isn't cancelled when the look for one before the step failed, since it may be
  a person's own; nor, for your own `vc_commit` or `vc_push`, when Claude Code asked for permission first, and then it waits for
  Josh. Known limit: after your own call was interrupted, or blocked by
  another hook or a deny rule, a box that comes up is still cancelled for up to 40 s, a person's own too.)
- **Before a commit over Studio Pro's connection (11.15.0 to 11.18.0), your own `vc_commit` and `vc.mjs` alike, documents a suite script
  changed are saved first** when one is open in a tab, since Studio Pro would hold the commit over them (SPB-328). It takes about
  half a minute, only after such a change; Studio Pro's Commit window opens and is cancelled. The answer names what was saved, with any
  edit of Josh's in that same document: tell him. When Studio Pro also has unsaved work the suite didn't make, nothing is
  saved and the commit is refused with the names: ask Josh, save as the refusal says once he agrees, then commit again. On a busy
  computer it can take up to about four minutes, or be refused because there was no time for it: nothing was done, so commit again.
  An Error box Studio Pro shows there stops the commit too, with its text: put that right first.
- **"UNSAVED: ..."** means Studio Pro asked about unsaved documents, was answered Cancel, and did nothing. It takes a document
  that was open in a tab while a suite script changed it for unsaved, though it is on disk, and File > Save All can't clear
  that. The save command the refusal gives (`save-app.ps1 ... -ForCommit`) saves every open document, so when one it names isn't the
  suite's change, ask Josh before you run it. Then the step again (SPB-301). On your own
  `vc_commit` the call times out behind the same question; the suite then answers it Cancel itself, says no commit is coming, and
  gives the save command: run that, then commit again (SPB-305). A question that was open before your call is only named: Josh answers it.
  Known limit: a question like it that a person opens by hand while your call is running can't be told from the call's own, and is answered
  Cancel too; nothing is lost, and they press their button again.
- **"could not be sent to the remote repository"**: Studio Pro made the commit and its push failed. The suite closes that box and says
  so. Never commit again: put right what it says, then push.
- **"served by another Studio Pro"**: another app answers on this project's port. Before the check for errors and again right before each
  commit and push, the suite proves that the Studio Pro on the port is the one that has this app open; when it is another, nothing is
  sent, and what you read over the connection can be the other app's too. Tell Josh; put the ports right (`open-studio-pro`) before
  going on. Nothing has to be closed for a commit by hand: Josh can press Commit and Push in this app's own Studio Pro, whose window
  doesn't go by the port. When it can't tell, `vc.mjs` says so and uses that window itself, and your own `vc_commit` or `vc_push` is
  refused and points to `vc.mjs` (SPB-300).
- **No answer isn't a refusal.** Only Studio Pro's own words that it didn't go end a commit or push. A time-out, a connection that broke or
  an answer nobody knows means it may still land: read what the suite says git shows, and never commit again.
- **An app with errors isn't committed through Studio Pro's Commit window** (SPB-050). When the app has errors,
  Studio Pro's Commit (seen on 11.15) asks "The project contains errors. Do you still want to commit?". Where
  `vc.mjs` uses that window (every version before 11.15.0, and on the others a commit that must combine or an app whose errors couldn't be told), it answers **No** (before the window or after its button), nothing
  is committed, and the refusal starts "ERRORS: the app has errors". That holds for a commit and for the
  local commit a pull makes first (the pull then doesn't run). Fix the errors (`check-all.mjs`, `mx check`),
  then run the step again; his ask is given back. If the refusal says the Warning is still open, wasn't
  answered, or the step didn't finish, his ask stays spent: Josh answers it No in Studio Pro and checks
  `git log`. **On 11.15.0 to 11.18.0** the commit goes through Studio Pro's connection (`vc_commit`) and no
  window, and Studio Pro commits over errors there without a word (seen on each of them, SPB-300). So the suite checks the whole app
  itself first, for `vc.mjs` and for your own `vc_commit`: errors refuse, nothing is sent, and the first few are named. When it says the
  app is still being checked (a minute or two after opening), call again in a minute; if it still is then, the refusal names `vc.mjs` instead. When it can't tell, `vc.mjs` uses the Commit
  window, which asks; your own call is denied and names `vc.mjs`. Errors Studio Pro counts that `mx check`
  doesn't include private constant values with nothing entered (a copy, a new machine): the next point.
- **Private constants with no value are named before a commit** (SPB-125). A constant set as Private in the
  active run configuration whose value this machine doesn't have (none stored, or stored by another machine or
  Windows user, so it can't be read) is error CE7159 to Studio Pro, though `mx check` and `check-all.mjs` show 0.
  Where Studio Pro's own commit refuses over errors (its Commit window, on every version before 11.15.0: `vc.mjs commit`,
  the local commit `vc.mjs pull` makes first, a hands-off `commit.mjs --via studio-pro`), the step refuses with
  "PRIVATE CONSTANTS WITHOUT A VALUE", each constant, the configuration and how to fix it, before anything is done,
  so his ask is given back. **On 11.15.0 to 11.18.0 the commit goes over Studio Pro's connection (`vc_commit`), which goes
  through over them, and the commit doesn't carry the gap, so there the same lines come as notes and the commit goes ahead** (the
  guard before `vc_commit`, and the same scripts when they commit over the connection). Tell Josh: he enters the values in Studio Pro
  (App > Settings > Configurations > the configuration > Edit > Constants > the constant > Private); on a proof copy
  `private-value.ps1` sets one (`-Config` for a configuration other than Default). **Studio Pro stores an entered
  value on this machine only when it closes** (seen on 11.17.0), so he then closes Studio Pro normally and it is
  reopened (`open-studio-pro`) before the step runs again. Lines starting "note:" never refuse: a check that can't
  run (no Studio Pro settings on this machine, or Windows not answering within 10 s), a value stored only under a
  spelling of the app's path other than the one Studio Pro has open, the open spelling having no settings entry yet
  (Studio Pro writes one at close), values whose readability couldn't be tested, an active configuration recorded
  that no longer exists, or settings that disagree on which run configuration is active. **With no active
  configuration recorded, Studio Pro is assumed to use the app's first one**: that is only proven with one
  configuration, so in an app with more than one it gives notes, not a refusal. To look without committing:
  `node "<suite>/lib/private-constants.mjs"` in the workspace (exit 1 names them, 2 couldn't check; `--json` carries
  the same lines). It reads the model as last saved and Studio Pro's settings on this machine
  (`%LOCALAPPDATA%\Mendix\Settings.sqlite`) and never shows a value. Tested on a fixture
  (`test/private-constants.test.mjs`) and live against Studio Pro 11.17.0's own check on a proof copy, with a value
  Studio Pro stored (read as present) and one copied from another machine (read as missing): both matched Studio Pro.
- **After a switch or a new branch**, Studio Pro opens on the new branch. Nothing is committed.
- **After a commit, merge or pull made outside Studio Pro** (git, another tool, or Josh in another window), Studio Pro
  still holds its own copy of the model in memory, and the next save writes that copy over what the merge put on
  disk. Before the next model write, Josh closes Studio Pro **without saving** and it is reopened (`open-studio-pro`).
  Seen on WebCoQuote, 2026-12-04: a merge committed while Studio Pro stayed open left the app settings and project
  security on the other side, so a later save dropped the merge's start-up flow, a module role and two private
  constant values.
- Destructive git is never this skill's: `git reset`, `checkout`, `restore`, `clean`, `stash` and `switch` wait
  for a yes Josh types: the command is refused once, and he is shown it with the words to type. Show him both, end your turn,
  and run the same command, unchanged, only after he has sent exactly that. Claude Code's own box may still follow. In a
  hands-off run and from a subagent they are refused; a force push is never made. A branch change in the checkout goes through
  `switch` / `new branch` here, not raw git.
