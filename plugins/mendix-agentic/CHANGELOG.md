# Changelog

## 2.3.0 (2026-11-16)

**"Commit as you go" for a session, and a failed commit that changed nothing doesn't use up Josh's ask** (SPB-291,
SPB-292).

**What a project must do on taking this release:** run the upgrade, then `/reload-plugins`. There is no setting: it works
in every project. A project whose own `CLAUDE.md` says Claude commits only when Josh asks each time should drop or
reword that line, or it contradicts the grant.

**What changes:**

- **"Commit as you go."** Once Josh types it in a session ("commit as you go", "commit and push as you go", "commit each
  ticket as you go"), the version-control guard lets a commit (Studio Pro's Commit and Push) through for the rest of
  that session without a fresh ask, and a commit under it spends none of his asks. It covers commit only: push, pull,
  switch and new branch still need his ask, and a commit that would have to combine with newer server work is
  refused, so the session asks him. Only a plain request counts (a polite "can you commit as you go?" is one): not
  another question, a mention, something reported, a quoted line, or one with a catch ("commit as you go but not this
  one", "… don't push"). Any later message of his that holds off a commit or push ("don't
  commit this one yet", "stop pushing", "leave it uncommitted", "ask before you commit") ends it until he says it
  again; in his latest message "hold this one", "leave it for now", "wait", "stop", "hang on" or "not yet" hold that turn too. Only words
  he typed in this session count (not another agent's message, a reminder, a compaction summary, or entries the
  transcript marks as another session's); helper agents and hands-off runs never get it. Core instructions and `version-control` tell sessions
  to commit each finished piece of work after its review and checks once it is said.
- **A Studio Pro step that failed having changed nothing gives Josh's ask back.** A commit, push or pull whose Studio Pro
  half fails with nothing moved (no commit made, the server's branch unchanged, no rebase or merge left open, not a
  clash Studio Pro backed out) leaves his message unspent, so the session can put right what stopped it (for example
  stop the local app) and run it again. A step that got part way still spends it, and so does a Commit window that
  closed with no commit (that is what Josh pressing Cancel looks like) and a failure that may not be over (a window
  still open, a wait that ran out). New `untouched()` in
  `lib/vc-pass.mjs`.

## 2.2.0 (2026-11-14)

**The six git rules ask instead of refusing** (SPB-286).

**What a project must do on taking this release** (a project still on 2.0.x does 2.1.0's steps first, running the first
upgrade itself):

- **Run the upgrade, `/reload-plugins`, then run the upgrade again; commit `.claude/settings.json` and
  `.claude/mendix-project.json`; then run the workspace doctor** until its *git ask rules* section says ok. The first
  run is 2.1.0's script: it installs 2.2.0 and records `"suite": "2.2.0"` but doesn't move the rules. The second takes
  exactly the suite's twelve git rules out of `permissions.deny` and adds them to `permissions.ask`; no other deny entry
  is touched, a `deny` list left empty stays as `[]`, and a further run changes nothing. If the second run refuses
  because `.claude/settings.json` can't be read or written, isn't a JSON object, or its `permissions`,
  `permissions.ask` or `permissions.deny` has the wrong shape, fix the file and run it again; nothing was changed.
  After `/reload-plugins` and until the second run, session start says the rules are still refused outright and the
  doctor warns.
- A project that wants one of the six refused outright keeps (or adds) a deny rule of its own spelled differently from
  the suite's, such as `Bash(git reset --hard:*)` or `Bash(git stash *)`: the upgrade removes only the suite's exact
  spellings (so `Bash(git stash:*)` in deny is always taken out), and the doctor lists the others as information.

**What changes:**

- **`git reset`, `checkout`, `restore`, `clean`, `stash` and `switch` (Bash and PowerShell) now wait for Josh's
  approval at the prompt** instead of being refused, so a plain `git switch <branch>` or `git checkout -b` can be
  approved. Proven live on Claude Code 2.1.325 with a bare `Bash`/`PowerShell` allow (headless `claude -p`): the calls
  weren't run without approval, ran once a stand-in prompt approved them, and weren't run without approval in
  `bypassPermissions` mode either. Per Claude Code's docs (not tried live) an ask rule also holds in auto mode and over
  a hook's "allow", and in `dontAsk` mode the call is refused rather than prompted.
- **Hands-off runs:** a run started with `-Print` (headless) can't approve, so these calls are refused there. A run
  kicked off in an ordinary `claude` window shows the approval prompt and **waits** for an answer, so an unwatched
  window run stops at that point instead of being refused.
- Sessions are told destructive git needs Josh's OK at the prompt (core instructions); in the Mendix checkout a branch
  change still goes through `version-control`.
- The upgrade reports *Git ask rules* (what it took out of deny and what it added to ask; `--check` previews both), and a
  later `REFUSED:` says the rules were changed. It also refuses a `permissions.ask` that isn't a list.
- The workspace doctor's section is now *git ask rules*: it warns on any of the twelve missing from `permissions.ask`
  and, separately, any still in `permissions.deny`. Session start names the rules still denied, and those in neither
  list.
- Renamed: `lib/git-deny.mjs` is now `lib/git-ask.mjs` (`ASKED_GIT`, `ASK_RULES`, `missingAskRules`,
  `leftoverDenyRules`, `moveGitRulesToAsk`; `readClaudeSettings` and `CLAUDE_SETTINGS` unchanged), and session start's
  `denyNote` is `gitRulesNote`. The old names (`DENIED_GIT`, `DENY_RULES`, `missingDenyRules`, `addDenyRules`) are
  removed.

## 2.1.0 (2026-11-13)

**The git guard is gone; six permission rules take its place** (SPB-283).

**What a project must do on taking this release:**

- **Run the upgrade yourself the first time** (in a terminal, or with `!` in Claude Code): the 2.0.0 git guard
  refuses the upgrade script when Claude runs it. Then `/reload-plugins` and **run the upgrade again straight away**:
  the first run is the old release's script and doesn't know the rules, and between the two runs nothing stops these
  git commands. The second run adds the suite's twelve git deny rules to `.claude/settings.json` (it needs GitHub, but
  the rules are written before that read). If it refuses because `.claude/settings.json` can't be read or written,
  isn't a JSON object, or its `permissions`/`permissions.deny` has the wrong shape, fix the file and run it again;
  nothing was changed.
- **Commit `.claude/settings.json`** (with `.claude/mendix-project.json`). The upgrade rewrites it in full (same indent,
  line endings and byte-order mark, but layout re-flowed, duplicate keys collapsed, numbers in standard form), so
  expect a whole-file diff the first time. Where the project has no `.claude/settings.json`, the upgrade creates one.
- **Titan Time: delete `"git": { "freeRepos": [...] }`** from `.claude/mendix-project.json`, then run the workspace
  doctor until it is clean. `git.freeRepos` is retired (only the guard read it), and hands-off runs refuse while any
  retired setting is in the file.

**What changes:**

- **Removed:** the git guard hook (`hooks/guard-git.mjs`, its `hooks.json` entry) and `hooks/look-only.mjs`, which only
  it used. It read every shell command and every script an interpreter ran, and refused 79 script commands in the
  suite's own folder (any script mentioning git and containing words like "exec" or "system"), which skipped checks
  and stalled upgrades.
- **Permission rules deny six git commands that throw away uncommitted model work:** `git reset`, `checkout`,
  `restore`, `clean`, `stash` and `switch`, as `Bash(git <cmd>:*)` and `PowerShell(git <cmd>:*)`. Proven live on
  Claude Code 2.1.325 over allow rules for all git (`Bash(git *)`, `PowerShell(git *)`); per Claude Code's docs a deny
  also beats a bare `Bash`/`PowerShell` allow. Every form of the six is denied, in every repo of the workspace
  (test and side repos too), read-only ones included (`git stash list` was tried), and a deny can't be approved at the
  prompt: do a branch change elsewhere by hand outside Claude, or in the checkout through `version-control`.
- **Not in the list:** other git that discards work (`git rm -f`, `git checkout-index -f`, `git read-tree -u`), which the
  old guard refused, is no longer stopped.
- **Commit, push and other git are not refused by the suite.** In the Mendix checkout, raw `git commit`, `push`
  (force included), `merge`, `rebase` and `branch -D` are no longer stopped by a hook. A command the project's own
  allow rules cover runs without a prompt: Titan Time, WebCoQuote and DataConnect allow bare `PowerShell` (so git
  through PowerShell runs unprompted; through Bash it prompts), Brookfield, Ameristar and the starter allow bare `Bash`
  and `PowerShell`. The project's own rules say when Claude commits; add a project deny rule if you want more stopped.
  `version-control` (guard-vc) and the command-write guard (guard-exec) are unchanged.
- **Not caught by the rules:** git with any option before the command (`git -C <path> …`, `git -c x=y …`,
  `git --git-dir=… …`), git by its full path or as `git.exe`, git inside `bash -c`, and git run from a script.
- **A rule counts only when written exactly** as the suite writes it (`Bash(git reset:*)`); a project's other spellings
  (`Bash(git:*)`, `Bash(git reset *)`) are kept and the suite's are added alongside.
- **Upgrade:** the project file is checked and the deny rules are written before anything else, whatever the install's
  source, so test copies that load the suite from a folder get them too. A later `REFUSED:` line then says the deny
  rules were added rather than "Nothing changed".
- **Session start** names missing rules (or says they can't be checked when `.claude/settings.json` is unreadable) in a
  workspace with a project file. The **workspace doctor** has a new *git deny rules* section; it warns, and the doctor
  exits 1, until all twelve are in the shared `.claude/settings.json` (rules in `settings.local.json` don't count).

## 2.0.0 (2026-11-13)

**The mirror is retired, and every project runs the same six gates** (epic SPB-265: SPB-266, SPB-267).

**What a project must do on taking this release:**

- Run the workspace doctor (`workspace-doctor.mjs`). Its new `== settings ==` section names each retired setting
  still in `.claude/mendix-project.json`, and any setting makes it exit 1 (its `== mirror ==` check is gone). A
  session Josh drives reads past them; **a hands-off run refuses until every retired setting and every old spelling
  the doctor names is gone** (including `screenDemo.dev`, `screenDemo.target: "dev"`/`"mirror"` and
  `mirror.mendixInstall`). The retired settings: `workflow.mirror`, `workflow.steps` (gate renames), the whole
  `mirror` block (move `mirror.mendixInstall`, if set, to the new top-level `studioProInstall`),
  `screenDemo.mirrorPort`, `gate1.output`, and `"mirror"` in `workflow.skip`.
- Finish or park any hands-off ticket before upgrading: its recorded gate results (no version marker) and any
  `**mirror** approved` line no longer count, and the mirror's `ticket/<id>` branch is left for you to delete.
- If the mirror's nightly check was on, delete its scheduled task
  (`schtasks /Delete /TN "mendix-agentic nightly - <name> <hash>" /F`) and `%LOCALAPPDATA%\mendix-agentic\nightly\`:
  nothing removes them any more.
- Screen demos: `screenDemo.target` is `"app"` or `"deployed"`. In a session Josh drives an old `"mirror"` reads as
  `"app"` and an old `"dev"` (with its `screenDemo.dev` block) as `"deployed"` (`screenDemo.deployed`); a hands-off
  run refuses until they are renamed. Saved demo scripts written for the mirror or `dev` sign in with `signIn()`
  instead of `go(…, {user, role, case})` (which now throws) and use `resolveDeployedBase`/`deployedClickAllowed`
  (`resolveMirrorBase`, `resolveDevBase`, `ensureMirror`, `stopMirror`, `devClickAllowed`, `MIRROR_CHROME_CSS` and
  `startDemo`'s `askedFirst`/`chrome` are gone). A
  deployed address must be `<cloud.subdomain>-<environment>.mendixcloud.com` (never production, prod, prd or live; a
  `*.mendixcloud.com` address needs `cloud.subdomain`) or `<app>-sandbox.mxapps.io`.
- Set `allowRunApp: true` where local screen demos, Gate 5's comparison with the approved design, and before/after
  pictures of a styling change are wanted. Without it Gate 5 lists the screens for Josh to look at.
- Install Playwright once per machine into `%LOCALAPPDATA%\mendix-agentic\playwright` (or `MENDIX_PLAYWRIGHT_DIR`); the
  first screen demo without it stops with the exact commands.
- Move the project's mirror folder to the 30-day holding folder and archive its GitHub repo; remove any
  `git.freeRepos` or `preCommit.checks` entry that points at it, and any `workflow.rules` file inside it; rewrite the
  project's own `CLAUDE.md` rules for six gates and no mirror.
- Fonts in Gate 1 designs are inlined from the checkout's `deployment/web`, which exists once the app has run
  (normal-style faces of weight 300–700; `--all-fonts` keeps the rest).

**What a project gets:**

- **Six gates, numbered the same everywhere:** 1 understand, 2 plan, 3 build, 4 review, 5 prove, 6 summary. Skills
  renamed: `gate-4-build` → `gate-3-build`, `gate-5-review` → `gate-4-review`, `gate-6-verify` → `gate-5-prove`,
  `gate-7-summary` → `gate-6-summary`. `gate-3-mirror` is gone. Projects can no longer rename gates; `workflow.skip`
  can still drop the plan stop (`"plan"`).
- **Gate 1 is always a local page** (`work/gate-1/<TICKET>.html`, built by `build-gate1-page.mjs` from
  `work/gate-1/<TICKET>.json`): the plain-language summary, a true-to-life design of only the part of the screen that
  changes (visible changes only), and the open questions, each with its recommended answer preselected, "Not sure,
  ticket it" and its own comment box, each design with a pick and its own notes, and one Copy answers button (the
  text is selected for Ctrl+C when the clipboard is refused). The page is rebuilt each round with only the chosen
  design and the questions still open, until Josh approves.
- **Designs match the app:** built from the app's compiled theme (`compile-theme.mjs`) and the exact markup Mendix
  renders (`gate-1-understand/reference/widget-markup.md`), each in its own frame, with realistic data and working
  tabs, group boxes, combo boxes and popups.
- **Design levels:** before a visible change Claude asks for a level in one line, with a recommendation, unless Josh
  named one: 1 the design he describes, 2 three or four options, 3 two to four helpers drawing six to eight, 4 five to
  seven helpers drawing ten to fifteen (`workflows/design-options.js`, `level` 3 or 4; directions that come back empty
  are redrawn with `rerun` and `firstId`). The old design-options comparison page is gone.
- **Auto-approve:** "Approved, auto-approve" at Gate 1 is recorded in `work/gate-1/<TICKET>.json`
  (`approval.answer: "approved-auto-approve"`, current round only) and Gate 2 writes `Auto-approve: yes`: the plan and
  the review level go through without stopping, unless the plan finds something Gate 1 never mentioned (who can see
  or change what, data deleted, a design that can't be built as approved). The summary stop and Josh's word before a
  commit are unchanged.
- **The page refuses bad input instead of guessing:** design and question ids are plain and unique, text is one line,
  an approval must be exactly the recorded shape, and each design runs in a sandboxed frame that cannot touch the page
  around it.
- **Gate 5 proves against the approved design:** the real app's screenshot beside the Gate 1 design on
  `work/prove/<TICKET>.html`, with each difference named. A styling change lists every page it can reach
  (`gate-5-prove/scripts/style-reach.mjs`, from the theme diff and the model on disk), with before and after pictures
  where `allowRunApp` is on. Its known misses are listed in the script and the skill as "check by eye".
- **Hands-off runs:** one approval (the plan), no mirror phase. An approved plan's approval section can only be
  written by the review page. In a workspace with `autonomous` set, in any session, the hook refuses Edit/Write to a
  plan's `## Approvals` section, and any shell command naming `work/plans` other than a plain read (no `;`, `&`, `|`,
  `>`, backtick or `$(`) while a plan there has approvals; any other change to the plan voids the approval. Gate
  results carry a version marker; results recorded before this release never count.
- **Gate 6 cleans up:** it removes the ticket's `work/gate-1/` and `work/prove/` files; git history keeps them.
- **Upgrading checks settings:** the upgrade-suite skill's mirror-engine step is replaced by a doctor run.
- **Removed:** the mirror engine, its checks, nightly run and port hooks, the styling fast lane, and the write hooks
  running on every shell command.

## 1.26.0 (2026-11-08)

**What a project must do on taking this release:** nothing. A project whose `.claude/mendix-project.json` was saved
with a byte-order mark (UTF-8, or UTF-16 from PowerShell's `-Encoding Unicode`) now has it read everywhere; before, a
UTF-16 file was treated as broken. While another agent (studio-agentic's AI Studio driver included) holds the input
lock, the session-start open of Studio Pro now opens nothing and says so, and revive closes and reopens nothing: run
`/open-studio-pro` (or revive again) once that agent has finished. Run revive as a background command and let it
finish: it can take up to about 15 minutes. mendix-starter 1.4.2 says so in its model-structure step. Half-done case
still open: in a hands-off run, revive lets the lock go between its close and `open-app.ps1`'s reopen, so another agent
taking it then leaves Studio Pro closed (as in 1.25.0).

The session-start open and revive take the input lock (SPB-256; twin of studio-agentic SAG-201):

- **`open-on-start.mjs --launch`** runs `open-studio-pro.ps1` holding `Global\agentic-input`
  (`skills/open-studio-pro/scripts/locked-launch.mjs`), released however the launch ends. While another agent holds it,
  nothing is opened or focused (exit 3) and the session tells Josh why. A launcher's own exit 3, 4 or 5 is reported
  as 1, so 3 always means the lock.
- **revive** (outside hands-off runs) closes and reopens Studio Pro in one step under one hold of the lock, so another
  agent can't take it in between. Refused, it says so, closes nothing and exits 1. Its reopen waits up to 12 minutes
  (it was 3.5), longer than the launcher's own waits, so it is never cut off while holding the lock.
- **No path is written into the PowerShell the locked launch runs**: the launcher, the workspace and the input-lock
  script reach it as environment variables, so a folder named with a curly quote (`Josh’s App`) can't end a string
  and run code. The launch command the session is told to run single-quotes its paths for Bash, so a folder name with
  `$( )`, backticks or `$` is passed as written.
- **Josh's own `/open-studio-pro`** is unchanged and takes no lock.

The input-lock check covers every form and the whole plugin (SPB-258; twin of studio-agentic SAG-139):

- Every `.ps1`, `.psm1`, `.mjs`, `.js`, `.cjs`, `.ts`, `.cmd`, `.bat` and `.vbs` file in the plugin that drives Studio
  Pro must be listed in `test/input-lock.test.mjs` with how it is kept safe, and each listing is checked, the rest of
  the listed file included. The check now sees SendKeys `Send`, SendInput, window messages, ShowWindow/SetFocus,
  starting Studio Pro (Start-Process and its aliases, `& studiopro.exe`, Invoke-Item, Process.Start, Node spawns,
  `cmd /c start`), kills (Stop-Process and aliases, taskkill, `.Kill()`, CIM Terminate, Node's `process.kill`), helpers
  mid-line, a script's own driving functions, and running `open-studio-pro.ps1`; it isn't fooled by `#` in strings or
  lock calls in strings or blocks. Its remaining limits are listed at the top of that test file.

Auto-push holds a release (SPB-262; twin of studio-agentic SAG-087 and SAG-039):

- **`plugins/` is held during a release** in the suite repository: while `.claude/state/release.lock` exists (taken with
  `node .claude/lib/release-lock.mjs start <version>`, removed with `end`; stale after its expiry, 24 h at most, or once
  its process ends, and still holding until removed), or while a `plugin.json` version differs between the working
  tree, HEAD and where the branch last met `origin`. Hand-staged `plugins/` paths are unstaged; renames into or out of
  `plugins/`, staged or not, are held whole; unpushed commits touching `plugins/` are not pushed, measured against the
  branch being pushed to (merging a pushed feature branch during a release doesn't push its bump).
- **Never pushes a tag** (`--no-follow-tags`, the branch named in full), and does nothing on a detached HEAD.
- **The settings file is read with a UTF-8 or UTF-16 byte-order mark** by every hook and script, the upgrade and the
  hands-off setup included (the upgrade writes a UTF-16 file back as UTF-8).
- The README's release steps take the lock first and remove it last.

## 1.25.0 (2026-11-07)

**What a project must do on taking this release:** nothing. The release check and upgrade protections apply to
upgrades made from this release on: the move to this release still runs the upgrade script of the version the project
has now. The first session start after it says nothing about releases until the background check has run again (the
check's files in the plugin's data folder have new names). The old unprefixed data files there (`newest-release.json`,
`refresh-started`, `releases.git`, `changelog-<tag>.md`) are no longer used and can be deleted. From this release the
suite's Studio Pro UI steps refuse, instead of acting, while another agent (studio-agentic's AI Studio driver included)
holds the input lock: hands-off runs, version-control's Studio Pro pull/merge (`vc.mjs` → `sp-merge.ps1`), run-app,
convert (`convert-ui`, used by the nanoflows route), and `open-studio-pro`'s revive, including the one mendix-starter's
`scaffold-model-structure` runs after each module. Run them again once that agent has finished. Half-done cases a
project can hit until SPB-259 ships: a hands-off run whose end-of-run close-app is refused still finishes "done" with
Studio Pro left open (close it by hand before the next ticket's branch step); `commit.mjs`'s route without Studio Pro
and `park.mjs` stop with a raw error if close-app is refused; revive in the hands-off route can close Studio Pro and
then have its reopen refused, leaving it closed. Known limit: the session-start open from 1.24.0 (`open-on-start.mjs
--launch`, through `open-studio-pro.ps1`) does not take the input lock yet.

The release check and the upgrade, hardened (SPB-254; ported from studio-agentic's SAG-055/SAG-174 fixes and this
ticket's review):

- **No inherited repository-locating or config-injecting `GIT_*` variables** (`GIT_DIR`, `GIT_WORK_TREE`,
  `GIT_CONFIG_*` and similar) in any git call or claude step; git's terminal and credential-manager prompts are turned
  off.
- **The releases repository (the changelog cache) is locked** while in use and moved aside before it is deleted; an
  ownership mark beside it keeps a folder this code didn't make from being touched.
- **Refused before anything runs:** a broken `.claude/mendix-project.json`, or an installed version that is not a
  version.
- **Recording changes only `"suite"`**, written whole and renamed into place, and only an X.Y.Z version is recorded.
- **claude is found on PATH outside the project folder and run by its full path** (in the project folder, as
  `--scope project` needs), with `NoDefaultCurrentDirectoryInExePath=1`;
  its outcome is decided on exit, and its process tree is stopped only on a real timeout
  (`MENDIX_AGENTIC_CLAUDE_TIMEOUT_MS`). The mendix-starter step runs the same way.
- **Strict version comparison**; a recorded suite that is not X.Y.Z is pointed at the upgrade.
- **Data files are prefixed `mendix-agentic`**, and a relative `CLAUDE_PLUGIN_DATA` is ignored.

One agent at a time on the mouse and keyboard (SPB-255; twin of studio-agentic SAG-041):

- **The Studio Pro UI scripts take the machine-wide input lock**, the named mutex `Global\agentic-input` that
  studio-agentic's AI Studio driver also takes (`skills/autonomous/scripts/input-lock.ps1`, a copy of studio-agentic's,
  pinned by hash in the tests). It is taken at once or refused, never waited for; a dead owner frees it.
  `%ProgramData%\agentic-input\input.lock` is an information record only.
- **Which scripts:** `ui.ps1` and `run-app-ui.ps1` take it as they load (so `convert-ui`, `private-value`, `sp-commit`,
  `sp-merge` and `run-app` hold it from their first line), `open-app.ps1` and `close-app.ps1` at their top, and both
  `Assert-Front`s check it first. While another agent holds it they stop with "refused: another agent is using the
  mouse and keyboard on this machine ..." before touching Studio Pro. Each releases it in a `finally` however it ends.
- **`open-studio-pro`'s revive close step** (close the window, then force-stop) holds it too: while another agent holds
  it, revive says "input lock held by another agent", closes nothing and exits 1.
- **Not covered:** Josh's own interactive `open-studio-pro.ps1` launcher (and the 1.24.0 session-start open that runs
  it, above), and the research tools in `planning/tools/`.

Notes corrected after release, 2026-11-07.

## 1.24.0 (2026-11-07)

**What a project must do on taking this release:** nothing. To keep a project from opening Studio Pro by itself, set
`"launch": { "onSessionStart": false }` in its `.claude/mendix-project.json`.

Studio Pro opens itself when a session starts (SPB-250):

- **A new session in a suite workspace opens the app** when its `mcpPort` doesn't serve it (`mcp-ping.mjs`: the app
  open, not just the server up). `hooks/open-on-start.mjs` runs `open-studio-pro`'s dry run (about 2 s); when it is
  clean, the session is told to start `open-on-start.mjs --launch` as a background command, and its `--wake` twin
  (`async`, `asyncRewake`) wakes the session at once so that happens before Josh types anything. The launch is
  `open-studio-pro`'s (backs up and sets the version's MCP port, opens the app, waits for it to answer), its output
  also in `.claude/state/open-on-start.log`. The session runs it, not the hook, because Claude Code ends every
  process a hook starts when the hook exits (tested, `Start-Process` included).
- **Resumed, cleared and compacted sessions don't; an app already answering is left alone; only one launch at a
  time per Studio Pro version** (a lock under `%LOCALAPPDATA%\Mendix`, taken exclusively: two sessions starting
  together, or two projects on one version, which share its port setting, don't both launch).
- **Something in the way is reported, never cleared.** When the dry run refuses (another Studio Pro of the version
  open, too little free memory, the model saved by another version, the port taken), the session is told why and
  carries on without the app. Nothing is closed or started.
- **Then Josh reconnects once with `/mcp`.** A session connects to Studio Pro once, alongside its start hooks, so one
  that started before Studio Pro answered has no mendix tools, and holding the start doesn't help (tested: a hook
  that held startup 30 s until a server answered still left the session without it). When the launch finishes the
  session is told, and tells Josh to reconnect, or what went wrong.
- **New setting** `launch.onSessionStart` (default `true`).

## 1.23.0 (2026-11-06)

**What a project must do on taking this release:** nothing.

Version control without the confirm box (SPB-245):

- **No more Windows Yes/No box.** `vc.mjs` showed one before every commit, push, pull or branch change, and it often
  never reached Josh's screen (in WebCoQuote it timed out unseen twice). Now Josh's message asking for the step is the
  go-ahead: the `guard-vc` hook still refuses any step his latest message doesn't ask for and still issues the
  one-use pass `vc.mjs` needs, and `vc.mjs` runs straight away.
- **`vc.mjs` prints what it is doing** before it acts (project, checkout, branch, the step, and for a commit the
  message), so the session can tell Josh.
- **With no box, reading his message is the only check, so it is tighter:**
  - the guard's one-use pass belongs to the workspace the command runs in (a leading `cd`, `Set-Location` or
    `Push-Location`, Git Bash `/c/…` paths included, else the shell's folder), kept in that workspace's own file;
    `vc.mjs` reads only its own workspace's. A session that is in a workspace may run version control only there.
    So a pass given for one project can't be spent by a run for another, and two projects' sessions don't overwrite
    each other's. (It names no session: another session in the same workspace getting round the guard isn't stopped,
    as before.)
  - one message allows each step once: a second commit, push, pull or branch change on the same message is refused.
    A workspace holds one pass at a time, so two calls can't both start. `vc.mjs` counts the step as soon as it takes
    the pass (so a run still getting ready can't be doubled) and gives it back if it ends without success before
    acting (Studio Pro not open, a git error), so that doesn't use up his ask. The shared record is written under a lock.
  - "Yes, commit to that.", "commit to option B", "commit to the blue layout" and the like are decisions, not a commit
    (unless the same clause asks to push: "commit to it and push"); "commit to main", "commit to develop", "commit to
    the feature branch" are commits. "Check in with Reed" isn't a commit; "push the button" isn't a push.
  - a branch his message names for the step ("commit to main", "update from main", "push to branch ticket/X-1") must
    be the one checked out: commit, push and pull act on the current branch only, so otherwise `vc.mjs` refuses and
    says which branch it's on. (The box used to show the branch; this replaces that.) Only the clause asking for the
    step counts ("commit and push, then switch to develop" names none), and only main / master / develop,
    "branch <name>" or "origin/<name>" (a path or a date isn't a branch).
  - "commit with the message …" and "commit to version control" are commits.
  - a branch switch or new branch that fails with nothing changed doesn't use up his ask.
  - The skill now says to run `vc.mjs` from the session's own workspace (`cd "<workspace>" && node …`).
  - Text pasted into his message still reads as his own words: the transcript doesn't mark it.

## 1.22.0 (2026-11-06)

**What a project must do on taking this release:** nothing.

Version control when the server has moved on (SPB-243):

- **"Commit, pull and push" now works when a teammate has pushed first.** Before, `version-control` refused a commit
  while the server had newer commits, and a pull with commits on both sides, so Josh had to do the round in Studio Pro.
  Now, when his latest message covers the whole round (a commit that also asks to pull, or a pull that also asks to
  push), Studio Pro combines his work with the server's and pushes the result: the Commit window's Commit and combine,
  or the Pull window's Pull, then Rebase complete's Push without testing, or the merge bar's Commit and Commit and Push.
  `vc.mjs` then checks the branch is level with the server and carries Studio Pro's note.
- **Rebase by default; merge when his message says "merge"** (and not "rebase"). The `guard-vc` hook reads it from his
  message and puts it in its one-use pass (`lib/vc-pass.mjs` gains `combine`; `takePass` now returns `{ error }` or
  `{ combine }`). `vc.mjs` refuses a `--combine`, `--rebase` or `--merge` flag.
- **One Yes/No box for the round**, naming the commit, the pull, how they're combined and the push.
- **A clash is backed out:** Studio Pro's Abort (and its discard / Yes), the files are as they were, nothing is pushed,
  and the step names the clashing files. A commit the step made stays as a local commit, and the refusal says so.
  A clash Studio Pro first reports as an Error ("Unable to merge changes", both sides adding the same file) is backed
  out the same way. When every local commit turns out to be on the server already (the rebase drops it as empty), the
  step finishes with nothing to push instead of waiting.
- **What counts as "merge":** the word on its own, not "merge request", "merge-dialog" and the like, and not after a
  "don't", "not", "rather than" … in its clause; and not when "rebase" is asked for too ("merge rather than rebase" is
  a merge, "merge or rebase" is the default rebase). A pull's round needs the push asked for ("pull, then commit"
  doesn't).
- **A pull that would combine is refused while there are uncommitted changes** (a back-out could go over them): ask
  for the whole round instead, which commits them first.
- **If a rebase or merge is ever left open** (a back-out that didn't finish), the refusal says so first and that
  nothing else should be done in the checkout until Josh settles or aborts it in Studio Pro.
- **Unchanged:** a commit or pull whose message doesn't cover the round is still refused, now saying what to ask Josh;
  everything else in 1.21.0's guard and box.
- **Studio Pro automation:** `sp-merge.ps1` gains `-Combine Rebase|Merge` (the vc.mjs route only), finds the merge bar
  and its buttons with no ids (11.12.6), presses a button that has no name by its inner text (the Warning box's
  "_Yes"), and takes a plain pull's result from the branch itself when 11.12.6 shows only a notification instead of
  the Information box (that pull used to fail after 180 s although it had worked). Studio Pro's own Crash Report box (a
  portal look-up failing on an app with no portal project) is left alone.

## 1.21.0 (2026-11-06)

**What a project must do on taking this release:** nothing. To use it, Studio Pro needs a saved sign-in for the
project's version control server ("Keep me signed in"), as for any commit Josh makes himself.

Version control when Josh asks (SPB-240):

- **Claude can commit, push, pull, switch branch and create a branch in the Mendix checkout, when Josh asks for it
  in his message.** The new `version-control` skill (`vc.mjs`) is the only way. Commit (always Commit and Push), push
  and pull press Studio Pro's own Version Control buttons, so the commit carries Studio Pro's metadata note like one
  Josh makes. Switch and new branch run git with Studio Pro closed and nothing uncommitted; a new branch is published
  at once, since Studio Pro can't show a branch that isn't on the server.
- **A new hook, `guard-vc`, holds it to that:** it refuses a `vc.mjs` step Josh's latest message doesn't ask for
  (only an entry a person typed counts: not an older message, a tool result, a notice, a skill's text, a shell
  command's output or Claude's own words; a question, a "don't", an "I'll … myself/later", "pull request", "push back"
  or "check out the logs" isn't asking; a commit isn't asked for when the message holds off the push; a prompt he
  declined or an interruption since means he hasn't asked; a switch or new branch needs the branch named). A hands-off
  run or a subagent is refused. It is on the safety floor, and no setting loosens it.
- **Josh confirms every step in a Windows Yes/No box `vc.mjs` shows** (system-modal, naming the project, checkout,
  branch and step, and the commit message; No by default, and no answer in three minutes is No). It doesn't depend on
  Claude Code's permission prompt, so it shows in any permission mode. `vc.mjs` takes no `--workspace`: it acts on the
  workspace it runs in.
- **Nothing goes around the guard.** When it allows a call it issues a one-use pass (`lib/vc-pass.mjs`: the step and
  branch, 90 seconds) that `vc.mjs` requires before doing anything, so a command the guard never recognised (a
  wildcard path, a path built at run time) does nothing. `sp-merge.ps1 -Mpr` runs only when `vc.mjs` drives it, and
  running Studio Pro's scripts directly is refused outside a hands-off run.
- **The git guard lets the suite's own `vc.mjs` through** (that exact file, never a copy); it still refuses any other
  script that runs git.
- **A commit is refused when an agent file (CLAUDE.md, .claude, .mcp.json, .ai-context, .mxcli and the rest of the
  workspace doctor's list, at any depth) is among the checkout's changes**, since Studio Pro's Commit takes every
  change on disk; files the project lists in `keepInCheckout` are allowed. When Studio Pro fails part way through a
  commit, `vc.mjs` says whether the commit was made (then only a push is missing).
- **Commit messages are held to the project's `outward.forbid` words.** A pull that would need a rebase or merge
  (commits on both sides), or a commit while the server has commits the branch lacks, is refused: combining them is
  Josh's call. A new branch whose publish fails is undone, leaving the checkout where it was.
- **Unchanged:** raw git in the checkout still only looks, and destructive git is refused everywhere. The git guard's
  refusal now points at `version-control`. `core.md` says the same.
- **Studio Pro automation:** `sp-merge.ps1` gains a `push` step and `-Mpr` (find the Studio Pro by the app's lock
  file, for a workspace with no `autonomous` block). The Commit window and message boxes are found by name when
  Studio Pro 11.12.6 reports no control ids, and a Sign In box fails the step with what to do.

## 1.20.0 (2026-11-06)

**What a project must do on taking this release:**

- **Titan Time:** merge its mirror's branch `spb-172-split-mixed-tests` when upgrading the mirror engine: it trims
  Titan Time's own copies of the mixed tests to its own facts now that the suite carries the general halves, and drops
  `test/S0/` from `test/sizes.json`.
- **WebCoQuote:** the trimmed copies of its mixed tests are already in its `ui` working tree.
- **Anything that reads `npm run diff -- --reference`'s exit code:** 3 now means every compared page was SAME but some
  selected pages are left out of the reference set (see below). The suite's own checks already read it.

Mirror reference pictures (SPB-165):

- **A mirror whose pages can't all be shot cleanly keeps reference pictures for the rest.** `npm run diff --
  --update-reference` leaves out a page whose shot fails for a reason of its own (an unresolved marker, a page error, an
  off-host fetch, a missing asset, a render that differs between two shots): it gets no picture, any old one is
  deleted, and it is listed with why in `baselines/left-out.json` (commit it with `baselines/`). The run ends
  `VERDICT written=N left-out=N` and exits 1 when the set has any page left out (0 the whole set, 2 nothing
  written); a run that names pages counts the whole set's left-out pages, earlier runs' included.
- **A busy machine never costs a good picture:** a page whose shot fails because the machine is loaded (never ready in
  time, main thread not held for the capture, a local request with no answer) is retried once; a second such failure
  writes nothing.
- **A set keeps one theme:** a theme, stylesheet, version or build failure writes nothing, and naming pages is refused
  when the rest of the set was shot with other stylesheets.
- **A partial set is never green:** `diff --reference` skips left-out pages (`LEFT OUT`, `VERDICT-LEFT-OUT pages=N`)
  and exits 3 when everything compared was SAME but pages were left out; `npm run check` and `gate` read that as
  PENDING. Gate 3 names the left-out pages for Josh's look.

Mirror tests (SPB-172):

- **The general halves of Titan Time's and WebCoQuote's mixed mirror tests are now the suite's** (`test/suite/` P1,
  P3, P4, P6, S0, S3, S4, S5, S6, S7, S8, S9). Each picks from its app by property and is NOT RUN where the app has
  nothing suitable or was never built, so Brookfield and Ameristar get them too. Sizes are in `test/suite/sizes.json`.
- **The routine checks run more:** `npm run check` now also runs S5/matrix, S5/pages and the new P6, S3, S4 and S8
  files; `npm run gate` adds the P1/interactive, S5/app and S5/profile browser tests; P4 and S9 run nightly. Expect
  longer runs and new NOT RUN lines where an app has nothing suitable.
- **Known gap, measured:** on 11.15 a container's `onClickAction` is stored last while the engine emits it after
  `widgets`; that one case reads NOT RUN (SPB-230), any other placement mismatch fails.

## 1.19.0 (2026-11-05)

**What a project must do on taking this release:**

- **Nothing is required.** Optional clean-ups once taken: WebCoQuote can drop its own `post-port-remind.sh` hook and
  its `.claude/settings.json` entry (SPB-151); after the mirror engine upgrade, Titan Time can drop its *Gate numbers*
  correction in `main/CLAUDE.md` and WebCoQuote the "`ui\CLAUDE.md` is the suite's engine manual" override bullet in its
  `CLAUDE.md` (SPB-145; lines listed in the repository's `planning/reviews/spb-145-evidence/project-lines-to-drop.txt`).
- **Recommended on 11.12.x:** set `studioProVersion` (every onboarded project already does), so the error gate and
  `check-all.mjs` send the right call shape first time; without it they give or try both shapes.

Safety:

- **The mirror's port write is covered by the safety checks (SPB-151).** `npm run port -- <Page> --apply` writes a page
  from a script, so until now it got no restore point, no first-write checks and no error gate. Before every Bash and
  PowerShell call the suite reads the command the way the shell does and finds each port, including ones behind `if`,
  loops, `timeout`, `eval`, `bash -c`, `powershell -Command`, `cmd /c`, `Start-Process` or `npm exec`.
  - **Before the call:** a restore point, then the first-write checks.
  - **Refused before anything is sent:** a page given by a variable, a loop or `xargs`; a port run in the background;
    `MIRROR_WORKSPACE` or `MIRROR_CHECKOUT` pointing elsewhere. While the preflight is on (the default), also a page
    that can't be named as `Module.Page` and a `--port` or `MIRROR_MCP_PORT` other than `mcpPort`; with
    `preflight.enabled: false` those go ahead, and a page the suite can't name is not held by the error gate.
  - **Once the command has run:** each page is held by the error gate until `ped_check_errors` on it is clean. The
    port's own check doesn't count.
  - Other shell commands pay one Node start before the call and one after.

Error checks by version (SPB-190):

- **Both argument shapes, by version:** `filters.documentNamePrefix` on 11.15.x, `documents: [{documentType,
  documentName}]` on 11.12.x; other versions read the tool's own schema. The 11.12.x whole-app check names every
  document (`studio-pro-authoring/reference/expressions-and-errors.md`).
- **The error gate's block message writes out the call for the project's version** (both shapes when no version is set).
- **`check-all.mjs`** picks the shape by version (`--shape` overrides), accepts typed names (`Page:Main.X`) so a mixed
  list runs in one go, and reports "Could not find" as NOT FOUND, never clean.

Instructions:

- **The mirror manual and port procedure follow the project (SPB-145):** steps are named by what they do, with
  `workflow.steps` and the project's `workflow.rules` (which win); the save and build clocks follow `studioProVersion`
  (on 11.12.2 or an untested version, treat a write as unsaved until Ctrl+S without counting on it); `git.freeRepos`, a
  dev port named in the project's rules, and `standardMendixMode` are honoured. Projects get it with the next mirror
  engine upgrade.
- **The builder and the build step name the page check's findings (SPB-200):** field events (`ACTION`), editability
  (`EDITABLE`) and what a text's `{1}` shows (`BINDING`/`CAPTION`).
- **`lint-register.mjs --command` prints a full-catalog build ahead of the lint (SPB-182),** on one line, so running
  what it prints gives a full-mode run the register counts.

## 1.18.0 (2026-11-05)

**What a project must do on taking this release:**

- **Shell writes into the checkout are now refused (SPB-131).** If Claude writes files in the checkout from the shell
  on purpose, list those folders in `checkoutWrites.allowedPaths` (relative to the checkout, `*` for one folder name),
  or those writes are refused. Titan Time: `["theme/web", "themesource/titan_theme/web", ".claude/lint-rules",
  ".claude/agent-memory", "docs", "tools"]`. WebCoQuote: `[".claude/lint-rules"]`. A project whose checkout is `"."`
  must list every folder it writes from the shell. Write and Edit are not affected. A project's own `guard-exec.sh`
  can then be removed, with its hook entries in `.claude/settings.json` (inside the checkout, remove the file with the
  Write/Edit tools or by hand: the new guard refuses a shell `rm` there unless the folder is listed).
- **Titan Time:** add `"keepInCheckout": ["CLAUDE.md", ".claude"]` (SPB-143) and `"nextTask": { "from": "jira" }`
  (SPB-146) to keep `/next-task`.
- **WebCoQuote:** set `"mendix": "11.12.2"` in `ui/package.json` and run `npm install` (SPB-159). Its own copy of the
  read-the-system-prompt rule can go (SPB-155), as can Titan Time's in its workspace `CLAUDE.md`.
- **Mirrors:** run `npm install` after the engine upgrade (`@babel/traverse` ^8 is now in the template).
- **A mirror that took 1.17.0 before its entry was finished** also gets that entry's later items with this release:
  a step where every test is NOT RUN is PENDING, a listed file no test group runs is a FAIL, `--take-suite all` never
  deletes a superseded file, the nightly job is rewritten (one per mirror folder, launcher in `%LOCALAPPDATA%`), and
  1.17.0's step 6: remove or narrow a `test/app-projects.ts` group whose files the suite's `unit` group also runs, or
  the check fails with "ran in more than one test group".

Safety:

- **New guard on Bash and PowerShell (`hooks/guard-exec.mjs`, on the safety floor) (SPB-131).** mxcli only reads:
  `exec`, `rename`, `init`, `new`, `add-tool`, `test`, `widget init/docs/extract`, `fmt -w`, `diag --fix`, `tui`,
  `docker`, the REPL and `-c` with any statement that isn't a read are refused, also through the `mxcli.cmd`, `.bat`
  and `.ps1` wrappers.
  mx.exe only looks (check, show-*, dump-mpr, analyze-mpr, diff, export-*, create-*-package). Ordinary shell writes
  into the checkout (or any other Mendix app folder) are refused: redirections, file commands, cmdlets, cmd's
  copy/del, .NET file calls, nested shells and scripts piped to a shell, xargs and find -exec, links already on disk,
  and removing the checkout. A path built at run time is refused when the shell is inside the checkout or names it (a
  remove, also when the shell's folder holds it). It stops the ordinary forms of an honest mistake and is not a
  sandbox: a link made earlier in the same command, a script file's own writes and the Write/Edit tools are not
  covered.
- **The Studio Pro launch check reads the model's version on Node 22.5 and later (SPB-132)**, through a child Node
  with `--experimental-sqlite` on 22.5-22.12; on older Node, or when it can't, it names why. It never writes the model
  file.
- **On 11.12.x an error check with an empty `documents` list no longer clears the error gate** (Studio Pro answers
  "No errors found." to it without checking anything) (SPB-162).

Messages and instructions:

- **Every session reads the Studio Pro server's own instructions first (SPB-155):** the core and the
  studio-pro-authoring front page say to read `mendix://studio-pro/system-prompt` before the first connection call.
- **"You're behind" names each release once (SPB-116):** "New in 1.18.0: A; B; and N more. In 1.17.0: ...", at most
  three releases; headlines keep ?, ! and abbreviation periods.
- **A skipped step is named by what it is, not a gate number (SPB-154),** in session start and the mirror engine.
- **Only tested versions (11.12.6, 11.15.x) skip the after-write "unsaved" note (SPB-161).**
- **`app-run.mjs` on 11.12.x exits 2 with one line** saying what runs the app instead (`run-app.ps1`, or Josh with
  F5); any other failure is one `FAILED:` line, never a stack trace (SPB-120).
- **The hands-off run's mirror page drops its dead "Open it in the mirror" link** and shows the path as text
  (SPB-133).

Planning, building and reviewing:

- **Gate 2's bug plan checks the authoring guide's known traps first (SPB-122);** a matching trap is the first
  hypothesis, otherwise the plan says "known traps checked: none match".
- **New setting `standardMendixMode` (default false) (SPB-149):** on, the builder, Gate 2, design options and the
  reviewer use Mendix's own widgets (tables become Data grid 2; `studio-pro-authoring/reference/pages.md`, "Standard
  Mendix mode"), and session start and the doctor say when it is on. Off, nothing changes.
- **`design-options` checks designs against the project's own screen rules (SPB-170):** the starter's rules apply
  only to `conventions: "starter"`. The workflow takes `projectFacts` (the output of `settings.mjs review`).
- **`page-guard.mjs revert` puts back only what changed (SPB-130),** at most one add or remove per list (more, or a
  changed type, replaces the owning object; `--root` for the whole page), and always lists the Data grid 2 column
  styling Josh must set back by hand (on 11.12.6 every page write strips it). The screen check also reports a text's
  `{1}` losing its attribute or source (BINDING, CAPTION), a changed or lost on-change/enter/leave action (ACTION) and
  an editability change (EDITABLE).
- **New skill `next-task` (SPB-146)** takes the top of the list a project keeps (`nextTask.list`, default
  `docs/next-tasks.md`; template in `skills/next-task/templates/`), following the project's "Next-task list" rules;
  it stops on a parked top item, starts at Gate 1 and never edits an outside board. `nextTask.from: "jira"` hands over
  to `next-ticket`.
- **New setting `keepInCheckout` (SPB-143):** agent files a project keeps in its checkout on purpose. The doctor shows
  them (and files the checkout's own git ignores, when nothing under them is tracked) instead of warning, and the
  reviewer's brief carries them.
- **`jira.board` is no longer a setting (SPB-125);** a file that still sets it is ignored.

Mirror engine:

- **On 11.15 (SPB-174, SPB-135):** a caption with a fallback text renders (the client's behaviour) instead of refusing
  the page; popup titles carry 11.15's heading role; a temporary checkout copy keeps the build's Mendix version; stock
  Atlas layouts (Atlas Core 4.5.0) render with their toggleable sidebar; outermost full-width grids get
  `container-fluid`; snippet calls are read with `pg_read_page`'s names. Fixed-width `container` and group box
  captions stay as before until measured.
- **A list over an association with no start variable follows the object in scope** instead of being unresolved.
- **The engine, session start and doctor warn when the mirror's `mendix` package isn't the project's
  `studioProVersion`** (a different version, a range, or one that can't be compared) (SPB-159). A warning, never a
  refusal.
- **`npm run generate` regenerates the composite widget definitions** from the checkout's widget packages (new step
  "widgets") (SPB-175).

## 1.17.0 (2026-11-05)

The mirror's three sizes of check come into the suite (SPB-164), merged from Titan Time's and WebCoQuote's own
`scripts/verify.mjs`, and every project with a mirror gets them:

- **Quick, after every mirror change:** `npm run check -- <pages>` — types, the stylesheet pipeline, the generated
  flows, the quick tests and the named pages against their reference pictures. Gate 3 runs it until it is PASS or
  PENDING (each PENDING line says what clears it).
- **Background, at the mirror's approval:** Gate 3's *After approval* starts `npm run gate` in the background (lint,
  reconcile, the background tests and the full reference sweep on top). Gate 6 reads it
  (`node scripts/verify.mjs --status gate`: NONE, RUNNING, PASS, PENDING, FAIL, and STALE when a mirror file changed
  after it started) and a FAIL means the change is not proven until it is clean. Gate 6's report has a `MIRROR` line.
- **Nightly:** `npm run nightly`, run by a Windows scheduled job when the project sets `mirror.nightly: true` (off by
  default; `mirror.nightlyTime`, default `"02:00"`). Each session start makes the job match the setting (creates,
  updates or removes it, and says so) and names a red last run, one that died, or one overdue while switched on.
  `node mirror/nightly.mjs status|sync|remove` by hand.
- **Every run writes its result** to the mirror's `out/verify/<path>.json`. A mirror with no reference set reports
  the picture steps PENDING instead of failing. `mirror.verifyThrough` (default `"M5"`) replaces Titan Time's
  constant and WebCoQuote's `mirror.config.json` → `verifyThrough`.
- **The suite's tests:** 78 test files under the mirror's `test/suite/` (P0-P3, P6, P7, S0-S8, and the runner's own),
  replacing 73 that were the same in both projects apart from names. Each picks what it checks from the app it runs in (a page,
  a role, a stylesheet rule) and reports **NOT RUN** with its reason when the app has nothing suitable; the check
  counts those apart from passes, and a step where every test was NOT RUN is PENDING (it proved nothing), never PASS.
  Tests about one app's own screens and fixes stay with the app.
- **Which tests run at which size:** `test/suite/sizes.json` (the suite's) and `test/sizes.json` (the project's,
  added empty when missing; never touched by an upgrade). Every test file under `test/` must be on one, or the
  check fails naming it. A file named on its own wins over a folder; a folder at the quick size takes only its
  non-browser tests.
- **Browser test groups** (`browser`, `browser-serial`) are now the suite's, in `vitest.config.ts`; a group of the
  same name in a project's `test/app-projects.ts` is left out. Each listed file runs in whichever group includes it
  (an app's own groups too); a listed file no group runs is a FAIL, named. Each run reads its own test report, so a
  check run while the background gate runs never reads the other's.
- **Upgrades list superseded files:** `machinery.json` → `superseded` maps a project's copy of a moved test to the
  suite's. An upgrade lists each one the mirror still has and deletes it only when named, `--take-suite <path>`
  (`all` never deletes one).
- **The nightly job** is written whole by the suite (a task definition, not schtasks' defaults, which never start a
  task on battery: on a laptop it sat "Queued"): it runs on battery, a night missed while the computer slept runs when
  it wakes, one run at a time, as Josh while he is signed in; Task Scheduler ends the launcher after two hours, and a
  run still going after three is named at session start. A job made with the defaults is
  made again. It is one per mirror folder (named after the project plus a short id of the folder, so a proof copy
  that kept the project's name gets its own); its launcher and a record of when it was scheduled live in
  `%LOCALAPPDATA%\mendix-agentic\nightly\`. A project renamed, or its mirror moved, has its old job replaced; switched
  off (or `node mirror/nightly.mjs remove`), every job its workspace scheduled is removed; switched on with the mirror
  folder missing, the job is kept and that is said each session (the folder may be on its way back); a mirror folder
  with `%` or `"` in its path is not scheduled; a job switched on with no result a day after it was scheduled is named.

**What a project must do on upgrade** (Titan Time and WebCoQuote; Brookfield and Ameristar only steps 1, 5 and 6):

1. `engine.mjs upgrade --take-suite scripts/verify.mjs,<each listed superseded path, compared with the suite's first>`,
   then `npm install`.
2. Delete the support files only the moved tests used: `test/S3/oracles/modal.ts`, `test/S0/snapshots/`,
   `test/S0/spike/`, `test/S1/checkout-copy.ts`, `test/S1/page/`, `test/S2/browser/`, `test/S5/edits.ts`,
   `test/P2/helpers.ts`, `test/P3/offline-guard.mjs`, `test/S7/lint/`; WebCoQuote also `test/S8/widget-xml.ts`,
   `test/S7/helpers.ts`, `test/S9/mdp.ts`, and its own `test/S6/roundtrip`, `test/S7/donor`, `test/S7/patch-safety`,
   `test/S7/added-keys` (Titan Time keeps its copies of those four: they test cases only its screens have).
3. Cut the check-runner half out of `test/S0/config-and-verify.test.ts` (it tested the project's old runner; the
   suite's is tested in `test/suite/verify/`).
4. Move `test/S3/orphan-classes.allow.json` to `test/orphan-classes.allow.json`.
5. Write `test/sizes.json` listing the project's remaining tests at their old sizes (the old `test:check` → quick,
   `test:gate` → background, `test:nightly` and `test:nightly-browser` → nightly). Ameristar: `test/poc/poc.test.ts`,
   which no check ran before. The old `test:*` npm scripts can go.
6. If `test/app-projects.ts` has a group (other than `browser` / `browser-serial`, which are now the suite's) whose
   files the suite's `unit` group also includes, remove it or narrow it: the check now runs every group, and a file
   two groups run fails as "ran in more than one test group".
7. Expect the new tests to find things the old copies didn't: the orphan-classes check now covers every module of the
   app's own (SPB-173 lists what it found), and `test/suite/S8/definitions` fails until the app's widget definitions are
   regenerated (`S8_WRITE_DEFINITIONS=1 npx vitest run test/suite/S8/definitions.test.ts`).

## 1.16.0 (2026-11-05)

The git guard closes its older bypasses (SPB-147). In the Mendix checkout it now allows only what it knows
is look-only, rather than refusing only the forms it knows are harmful:

- **Look-only, by allow-list** (`hooks/look-only.mjs`): each read-only command (status, log, diff, show,
  branch, reflog, remote, config, grep, fetch and the rest) with the exact options it may carry. Anything
  else is a change: refused in a Mendix repo, a question in a side repo. That closes the read-only commands
  that write (`diff --output`, `remote -v set-url`, `config --unset/--remove-section/-e`, `reflog
  expire/delete`, `branch -df/--dele/<name>`) and the ones that run programs (`grep -O`, `-c core.fsmonitor`
  and any `-c` but colour and path quoting).
- **Top-level options**: only the known ones pass (`-C`, `--no-pager` and the like); one that takes a value
  (`--namespace`, `--attr-source`, `--super-prefix`) no longer hides the real subcommand, and an unknown one
  is refused. Chained `-C` resolves as git does (each relative one from the one before).
- **Spellings and prefixes**: git is found however the shell spells it (`g\it`, `g''it`, `"g"it`,
  `$'\x67it'`, `g${x}it`, PowerShell ``g`it``); prefix commands are read past with their own options (`nice
  -n 5`, `env -i`, `env -C <dir>` (followed), `sudo -u`, `time -p`, `command -p`); `NAME=value` words before
  git make it a change; a program named by a variable alongside git is refused.
- **Folders**: a cd behind `builtin`, `command` or `X=1` is followed, a `( … )` group's cd ends with the
  group, and after `popd`, `Pop-Location`, `cd -` or a cd inside a sub-command the guard treats the folder
  as unknown: only look-only git passes without a full `-C` path.
- **Environment**: setting any `GIT_*` variable, `HOME`, `USERPROFILE` or `XDG_CONFIG_HOME`, PowerShell's
  `Env:` drive, `SetEnvironmentVariable`, or a bash `export`/`declare` whose name isn't written out, in a
  command that runs git, is refused (it was a question in a side repo).
- **Shortened destructive options**: `reset --har/--mer/--kee` are refused like the full ones.
- **PowerShell 5.1 quoting** git would read differently from how the command shows (an empty `''`, a quoted
  word holding `"` or ending in `\`, a quote run straight into more text like `'x'--force`) is refused, with
  how to write it plainly (it was a question).

- **From the fresh-context review:** a quoted `">"` is an argument, not a redirection; a line ending in `\`
  (bash) or a backtick (PowerShell) runs on into the next; `-U`, `--unified`, `--min-parents` and
  `--max-parents` take a value only when attached; git inside `{ }` blocks, function bodies, `case` arms,
  `trap` and `source` is judged, with the folder unknown inside a block; `timeout`, `winpty`, `stdbuf` and
  `coproc` are read past, and `node`, `python`, `perl`, `bash.exe`, `pwsh.exe`, `Invoke-Command`,
  `Start-Job` and .NET calls that mention git are refused; PowerShell `$x = git …` is judged; `config edit`
  and `fetch --prune-tags` are changes; `Push-Location -StackName`, `eval cd`, a cd through a variable or a
  .NET call leave the folder unknown; a variable set again another way (`for M in`, `read M`, `Set-Variable`,
  `$script:m`) is not trusted; git output redirected onto a file in the checkout is refused. Also look-only
  now: `stash list/show`, `tag` listing, `worktree list`, `submodule status`, `diff-tree`, `config get <key>`,
  bare `--color`, `--ignore-cr-at-eol`.
- **From the second review:** in bash a `{` is a block only where a command starts, so brace expansion
  (`git {commit,-am,x}`) is read as a word, and a `{a,b}` word in a git command is refused; every word the shell
  expands (`$X`, `$( )`, globs, PowerShell `( )`, `[cast]`, `@( )`) is never look-only, and an expanded
  subcommand or an expanded argument to a destructive command is refused; git named through `$@`, `$(:)`, a
  variable, a PowerShell `'g'+'it'`, a glob or an alias is found; prefixes and interpreters are matched by name
  whatever their path (`/usr/bin/env`, `env.exe`), and `awk`, `sed`, `start`, `saps` refuse alongside git;
  `git-lfs` and the like are judged as `git lfs`, `scalar` as a change; a `.git` folder that isn't a repo is
  skipped as git skips it; `CDPATH` and a `~` target leave the folder unknown; a variable named in quotes
  elsewhere (`Set-Variable -Name 'm'`, `eval "M=…"`) is not trusted; `clean --force`, `checkout <commit>
  <path>`, `rm -f`, `checkout-index -f` and `read-tree -u --reset` are refused as destructive; `git help` is no
  longer look-only (it opens a browser). Reads allowed again: `diff --color-moved/-W/--submodule/
  --word-diff-regex`, `--ignore-submodules`, `status --column`, `log -g/--left-only/--mailmap/--notes`,
  `rev-parse --git-path`, `cat-file <type> <object>`, `fetch origin main`, output saved under `$env:TEMP`.

- **From the third review:** bash `$'…'` is read the same way everywhere; a cd after `then`, `do`, `&&` or
  `||`, or beside `|`, `&` or a following `||`, leaves the folder unknown (a cd before `&&` is followed); a quote
  spanning lines carries on (here-document bodies are read line by line); `#` and PowerShell `<# #>` comments
  are dropped; a program name the shell builds is refused unless it is a `$VAR` set to a literal; `hash -p` and
  copying git itself are refused; any program given git as an argument is refused unless it only prints, lists
  or searches; a `-C` value the shell expands is an unknown folder; a `.git` file counts as the repo it points
  into; destructive shortenings (`--f`, `--forc`, `--res`), `checkout <file>`, `checkout '*.txt'`,
  `--pathspec-from-file`, `-c alias.*` and any `-c` beside a destructive command are refused; `HEAD>file`, `>|`,
  `&>`, `>&file` and `{ …; } > file` onto the checkout are caught; `git --help` is refused (it opens a viewer).

- **From the fourth review:** PowerShell `&git`, `&'git'` and `.'git'` with no space are read as running git;
  `-C <checkout> --work-tree=<elsewhere>` judges the checkout too; `PROGRAMDATA` and `ALLUSERSPROFILE` count as
  config locations, and one set through `for`, `read`, `export` and the like (no `=`), or any `[Environment]::`
  call beside git, is refused; PowerShell aliases made through the `Alias:` drive are refused; a value taken
  from the next word never starts with `-` (`log -L --output=…`).

- **From the fifth review — one scanner** (`hooks/shell-read.mjs`): statements, quoting, `$( )` inside quotes,
  here-documents (any delimiter spelling, also inside `$( )`, so `git commit -m "$(cat <<'EOF' …)"` works),
  PowerShell here-strings, `$(( ))`, comments (only where a word starts) and continuations (never in a comment)
  are read the way the shells read them. Also: PowerShell `` `0 `` and `` `" `` refused; a stored `$( )`, `${…@P}`,
  `iex`/`Invoke-Expression`/`InvokeScript` and interpreters given built arguments refused alongside git; any
  argument with git in a command position (`cmd /c git …`, `!git …`) refused unless the program only prints or
  searches; code interpreters fed by a pipe or here-document alongside git refused; writers (`tee`,
  `Set-Content`, `Out-File`, `cp`…) and `<>` into the checkout or a `.git` folder refused; git folders followed
  through gitdir files, links and `commondir`; PowerShell `( )` is not a subshell; `checkout :<magic>` and
  `read-tree -uv --reset` refused; `rm --cached --force` is not destructive; commands over 50 KB that involve
  git refused.

- **From the sixth review:** the scanner tracks word boundaries (an escape or continuation before `#` is not a
  comment), reads `$[ ]` as arithmetic, and `(( ))` as arithmetic only when it holds no command; `{` is a bash
  block only before whitespace; interpreters given a `<<<` here-string naming git, text piped into any shell or
  interpreter, encoded PowerShell commands, `hash -p`, `set -a`, `${GIT_X:=…}`, and PowerShell item verbs with a
  built path are refused; PowerShell commas mark a word as built; more writers (`Tee-Object`, `Export-Csv`,
  `sponge`) and glob targets are caught; a `.git` folder needs HEAD, objects and refs; `fetch --tags` is no
  longer look-only. Everyday commands pass again: `gh`/`npm`/`node` with text that names git, `[ … ]` tests,
  loops over git, output under `$TEMP`, and a `-C` folder the guard can't resolve for look-only git.

- **From the seventh review:** interpreters are strict (any mention of git in the code they run is refused, cmd
  `^` escapes included); `$( )` inside arithmetic is judged; `$'EOF'` delimiters end at `EOF`; PowerShell `{`
  opens a block unless it is `${ }` or `@{ }`; `case` arms inside `$( )`; `\U` escapes; `rg --pre`; any program
  but a plain reader given a `.git` path, a `.mpr` file or `mprcontents` alongside git is refused; a changing git
  command naming a path in the checkout (push, clone, init, worktree, archive, `--output=`) is refused; sourced
  scripts and `.ps1` scripts leave the folder unknown; writing git commands into a file is refused, and a script
  an interpreter runs is read first and refused when it runs git.

- **From the eighth review:** `(( ))` and `$(( ))` are arithmetic exactly when bash says so (the inner `(`
  closes right before the outer `)`), whatever they hold; here-document end words are decoded as bash decodes
  them; in PowerShell a `#` after a closing quote or a comma starts a comment; a PowerShell word with a space
  ending in `\` is refused; launchers (`chroot` and the like) and globs naming git are caught; `fetch` is
  look-only only from a configured remote. Interpreters running a script with variable or glob arguments
  (`node --test …/*.mjs`) are no longer refused: only their code, or a program read from a pipe, is judged.
  Clustered short options ending in one that takes a value (`grep -nC2`) are understood.

- **From the ninth review:** `$( )` in an unquoted here-document body is judged; `<<` in an array subscript is
  a shift; a `--git-dir`/`--work-tree` value the shell builds is an unknown folder; PowerShell trims program
  names; shell code given to `bash -c` and `powershell -Command` is judged as shell code, cmd `%VAR%`-built
  commands and joined strings (`'g'+'it'`) are caught; .NET/COM/WMI process launches, stored `$( )` evaluated
  later, running a file the same command writes, and `PATH`/`BASH_ENV` changes alongside git are refused;
  PowerShell writers given an expression path are refused; `PopLocation` and a cd to a glob leave the folder
  unknown. A bare `*` no longer reads as naming git (so `rm -rf dist/*` and the like pass), writing notes that
  mention git commands is no longer refused, and `git remote show` is look-only.

- **From the tenth review:** `test -v`/`[ -v` and escaped `\$(` join the stored-command check; namerefs,
  `getopts`, `let`/arithmetic assignment, `select`, `exec {v}>`, `wait -p`, `coproc` and `mapfile` alongside git
  are refused; PowerShell's environment reached through `New-PSDrive`, `Set-Location Env:` or an Environment type
  is refused (reading `Env:` is fine); PowerShell's Unicode spaces are read as spaces; `xargs` running a launcher
  or shell, `parallel`, `| cmd` and `/dev/stdin` are refused; programs read through `<` and shell scripts that
  build git's name are judged; `function:`, `Add-Type` and aliases from expressions are refused; any write into
  a `.git` folder or a glob naming one is refused; `gh pr checkout` and `gh repo sync` in the checkout are
  refused. Reads allowed again: `-c core.pager=cat`, `--no-show-signature`, `--color-moved-ws=`, `diff --no-index`.

- **From the eleventh review** (the first with no new way past): brace lists are found in one pass, so a
  command with thousands of `{a,` groups no longer stalls the hook; `export`/`declare` of a name the shell builds
  alongside git is refused; a sourced file is read first and refused when it sets git's variables, runs git, or
  can't be read; `symbolic-ref <name>`, `show-branch` and `notes show/list` are look-only.

- **From the twelfth review:** a here-document's end word is matched as bash matches it: an unquoted body's
  continued lines (`EO\` then `F`) are joined first, and `$( )`, `${ }` and `` `…` `` in the end word are literal.

- **From the thirteenth review:** line ends and spaces are read as each shell reads them: in bash every CR is
  deleted first (as Git Bash does) and only space, tab and newline split words (so NBSP, `\v` or `\f` before `#`
  is no comment), and in PowerShell a lone CR ends a statement. **A folder change the guard can't be sure takes
  effect** (one that may fail, sits in a `case` arm or an `if`/loop body, or could be redone later by a `trap`, a
  function named `cd` or a PowerShell breakpoint or lookup action) no longer makes a git change in the checkout a
  question: every folder the command has been in counts, and a change is refused if any is the checkout. In
  practice: when starting in the checkout, use `git -C <repo>` rather than `cd` to commit in another repo. A glob
  that could name git behind a prefix (`env /mingw64/bin/?it.exe`), a script run by its path with no extension or
  `.bash`, and interpreter code that names a model file or `.git` alongside git are refused; `perl -pe`,
  `node -pe`, `bash -xc` and `python -Bc` are read as code. `log --decorate-refs[-exclude]=` is look-only.

- **From the fourteenth review:** thousands of `|`, `;` or `&` no longer slow the hook (and the length cap runs
  first); git attached to an option (`--use-compress-program="git commit …"`, `--filter=git …`) counts as git; a
  `.git` folder named through a glob (`.[g]it`, `.?it`) is caught; writing git's own config files (`~/.gitconfig`,
  `~/.config/git/config`, `etc/gitconfig`) is refused (use `git config --global`); a folder that is itself a git
  folder whose `commondir` points into the checkout is judged as the checkout.

- **From the fifteenth review:** a `.git` folder or git config file named through a bash brace list
  (`app/{.git,z}/config`, `.{g,}it`), a glob on the file name (`~/.gitconfi?`) or the Windows short name `GIT~1` is
  caught like the plain name.

Still open, and filed as SPB-171: git whose name is built while the command runs in a way that leaves no
trace of "git" in the text (PowerShell `-f` formatting and the like). Reading the command text can't close it.

**What a project must do:** nothing. A read in the checkout with an option the list doesn't have is refused
with a note on the plain form; if one is needed, it is added to `look-only.mjs` in a suite release.

## 1.15.0 (2026-11-04)

The Gate 5 reviewer judges each project by its own rules (SPB-144):

- **Every reviewer is handed the project facts**: `node lib/settings.mjs review` prints whether the
  starter's house style applies, the project's rule files (`workflow.rules`, resolved in the workspace,
  a missing one marked), its naming rules and where its email list is. Gate 5 passes them word for word to
  each reviewer; the level 4–5 workflow takes them as `projectFacts`, and a reviewer handed none runs the
  command itself. Hands-off runs use the same Gate 5, so they get them too.
- **The project's rules win.** The reviewer reads every rule file in full before its checklist. A rule
  that allows something by name (a named anonymous grant, agent files kept in the checkout, an accepted
  exception) is not a finding; it goes under NOTED as allowed by that file and section, and the allowed
  thing is still checked against the rule. The report gains a `RULES` line.
- **The starter's house style binds only a starter project** (`conventions: "starter"`): naming beyond
  the project's own rules, numbered folders, unit-test placement, no attribute defaults or validation
  rules, ACT_ flows, Core 998 constants, the environment register, no Atlas classes, `shared_` containers.
  Elsewhere none of those is a finding. Naming follows `naming.rules` (the starter's or the project's
  file), else the project's rule files. The general safety and correctness rows apply to every project.
- **The brief also carries** the unit-test folder (`tests.unitFolder`, the starter's for a starter
  project, or none with `tests.unit: false`), a project naming file marked when missing, and every setting
  written wrongly (`Settings problem:`, which the reviewer reports, since the facts after it use defaults).
  A rule file the project named and lost is `MISSING`, a finding; the default `CLAUDE.md` not being there
  is not.
- **The adjudicator gets the project facts too** (level 4–5 `adjudicate` takes `projectFacts`): when a
  dispute turns on a project rule, it reads the rule files and rejects a finding the rule allows by name,
  if the model shows the thing is what the rule describes.
- **New setting `docs.emailCatalog`** (README): where the email list lives, relative to the workspace. A
  starter project defaults to `docs/email-catalog.md`; a project with none set gets no email-list check.

**What a project must do:** nothing for a starter project. A project that kept its email list elsewhere
sets `docs.emailCatalog` (Titan Time: `"main/docs/reference/EMAIL-CATALOG.md"`). A project that pasted
its rule sections into every reviewer brief by hand can stop: the rule files reach the reviewer whole.

## 1.14.0 (2026-11-04)

The pre-commit check works on Studio Pro 11.12 projects and projects that aren't the starter: a change
list without `changes.json`, lint and the project's own checks that stop a commit, and switches for unit
tests and new end-to-end specs (SPB-129):

- **The change list from disk** (`pre-commit-check/scripts/change-set.mjs`): every model document changed
  since a commit (default `HEAD`), by name, module and folder, added / modified / deleted, with a domain
  model's added, changed and removed entities and associations and any rename, plus the other changed
  files, and when the model was last saved (the newest of the `.mpr` and the changed documents). It works
  with a checkout in a subfolder of its repo. It reads the saved model, so on 11.12 it needs Josh's save; on 11.15 it cross-checks
  `changes.json`. Step 0, Gate 7 and the Gate 5 reviewer use it where `changes.json` doesn't exist.
- **Step L: the checks that stop a commit** (`pre-commit-check/scripts/project-checks.mjs`): lint when
  `lint.enabled`, then each of the project's `preCommit.checks`. Lint stops the commit only on a finding
  the change brought: on an element it touched, not accepted in the register, and not there at the base
  (the script lints the base too, from git, with today's rules). A run that couldn't see (fast-mode
  catalog, no result, rules not loaded) stops it as untrusted. Each project check runs as a shell command
  in its folder; every one runs, and any that fails stops the commit. **A hands-off run's
  `gate-result.mjs 6 green` runs it**, so a failure records Gate 6 red and the run parks.
- **New settings** (README): `tests.unit` (`false`: no step writes, proposes or runs unit tests; clicks to
  try instead), `tests.unitFolder` (now read: where tests are written, and where `find-affected-tests.mjs`
  and `run-unit-tests.mjs` look), `tests.newEndToEnd` (`false`: no new end-to-end spec; a hands-off
  run's `commit.mjs` refuses when its copy of the tests repo gained a spec file, `*.test.*` or `*.spec.*`,
  not a fixture or a moved spec) and `preCommit.checks`. A `lint` or `preCommit` setting written wrongly
  stops the commit rather than switching the checks off.
- **Lint rules load from beside the app.** mxcli reads a project's own rules only from
  `.claude/lint-rules/` in the checkout, never the workspace. `lint-register.mjs` now reads that folder,
  and says `MISPLACED` (exit 1) when the rules are only in the workspace, where lint never sees them.
  `lint-register.mjs --command` prints the app path with forward slashes (mxcli can't open a backslash
  path). The lint step adds `/.mxcli/` (mxcli's catalog) to the checkout's local exclude list when the
  checkout doesn't ignore it, so it never goes into a commit.
- **`lint/rules/example_microflow.star`** (CUSTOM002) accepts every flow prefix in the suite's naming
  rules, unit tests (`UT_`, `TEST_`), nanoflow prefixes and `Setup` / `TearDown` included; before, it
  flagged every test.
- **What a project does:** with lint on, copy `lint/rules/example_microflow.star` into the checkout's
  `.claude/lint-rules/` again, and make sure the rules are there, not only in the workspace
  (WebCoQuote's are only in its workspace: lint has been running Mendix's built-in rules alone). Set
  `tests.unit`, `tests.unitFolder`, `tests.newEndToEnd` and `preCommit.checks` where they apply (Titan
  Time and WebCoQuote: SPB-142 and SPB-153).

## 1.13.0 (2026-11-04)

Screen demos can record the design mirror and cloud dev, chosen by a setting (SPB-128):

- **`screenDemo.target`**: `"app"` (the default; the local run, as before), `"mirror"` or `"dev"`.
  New settings, all optional and listed in the README: `screenDemo.mirrorPort` (5173),
  `screenDemo.dev.url`, `signInPath`, `usernameField`, `passwordField`, `signInButton`, `passwordEnv`
  (`MX_DEV_PASSWORD`) and `changeAccounts`.
- **Mirror:** recorded for Gate 3's hand-off. The recorder refuses anything that isn't this project's
  own mirror (`NOT-THE-MIRROR`, `WRONG-MIRROR`), starts the mirror when nothing is on its port and
  stops it afterwards, signs in through the address (`go(path, caption, { user })`), and hides the
  mirror's control bar. Captions follow `screen-demo/reference/mirror-limits.md`, Titan Time's and
  WebCoQuote's lists merged. Recording the local app on a mirror project needs asking Josh first
  (`ASK-FIRST` until `askedFirst: true`).
- **Dev:** the address and sign-in fields come from settings; `signIn(username, caption, { password })`.
  Look only: `click()` refuses a control whose caption or widget name reads like a change, or that has
  no caption, and `ok()` refuses a question box (`LOOK-ONLY`), unless the account is one of
  `changeAccounts`. Only an `<app>-<environment>.mendixcloud.com` address is accepted, never
  `<cloud.subdomain>.mendixcloud.com` or a custom domain. `cloud-dev-proof` now records its video this
  way.
- **`d.tab()`** draws the browser tab (the page's icon and title) over the page, for favicon and
  tab-title changes, on any target.
- Gates: Gate 2's Demo line names where it is recorded; Gate 3's hand-off carries the mirror video;
  Gate 5 skips its recording with one line on a mirror or dev project; Gate 6 then compares with
  Gate 3's screenshots.
- **What a project does:** nothing, to keep recording the local app. To record the mirror or dev, set
  `screenDemo` in `.claude/mendix-project.json` (Titan Time and WebCoQuote: SPB-102 moves them).

## 1.12.2 (2026-11-04)

Third review of the 1.12 picture checks and port report (SPB-104):

- **Port report, unsorted maps:** the line now says it is the port's own revert (a whole-page write)
  that can't put the page back exactly, and, for an op-by-op port, that its own revert ops in
  `plan.json` write only what it changed and may: try them first. Git is still the sure way.
- **Port report, errors:** a run that stopped with an error is described as stopped "before or after the
  write"; one with nothing to send counts as nothing written. With several runs, a damaged one is named
  and the others are still printed (exit 2).
- **Gate 3's first check:** when it stops on a page with no picture or a picture for a page that is gone,
  both lists are worked out by hand and the check re-run on the rest; a folder for a removed page is
  deleted before the set is re-taken. A run that ends with no verdict for another reason (a failed shot)
  means carrying on without the comparison, not "the set is behind". The fast lane names which step it
  means.
- README matches Gate 3: the full comparison at Gate 3, `--reached-by` in the fast lane.
- **What a project does:** upgrade the mirror's engine. Nothing else.

## 1.12.1 (2026-11-04)

Fixes to 1.12.0's picture checks and port report, from two fresh reviews (SPB-104):

- **The port report reads the right page for "can't be reverted exactly".** Putting a page back over the
  connection is a whole-page write of the page as it was before the edit, so the report now counts the
  out-of-order design-property maps in that before-value (in `plan.json`'s ledger), not in the edited page.
  1.12.0 could say a page was safe to put back when it wasn't, and the reverse. A run that kept no
  before-value says it can't tell.
- The port report also: says "may have been applied" for a run that stopped with an error (it can stop
  before writing); reports an identity proof write (`--identity --apply`) as applied, not "nothing to
  send"; lists the whole-page undo record on its own line and only while the page is still edited; labels
  op-by-op's reasons apart from the real refusals; finds a page's runs from the folder name, so one
  damaged `plan.json` no longer stops it (an unreadable run is exit 2).
- **Gate 3 checks the reference set is current before anything changes.** `npm run diff -- --reference`
  first; when the set is behind (a page added since, an earlier port or style change never re-shot) it
  names what had already moved (pages that differ, theme-changed pages whose pixels moved, pages with no
  reference, re-running on the pages that have one when a missing one stops the check), then rewrites the
  whole set before the change. The comparison before the hand-off is the full `--reference`;
  `--reached-by` is only for the styling fast lane, where nothing but SCSS changed.
- Mirror `EXTRACTION.md` no longer says the picture comparison is dropped.
- **What a project does:** upgrade the mirror's engine. Nothing else.

## 1.12.0 (2026-11-04)

Titan Time's picture checks and WebCoQuote's port report, for every mirror (SPB-104):

- **Reference pictures.** The mirror keeps one committed picture of every page in `baselines/` (the
  project's own; an upgrade never touches it). New engine command `npm run diff` (`scripts/diff.mjs`) and
  `npm run diff:reference`. Gate 3 now starts the set when a mirror has none (`npm run diff --
  --update-reference`), compares every change with it before the hand-off (`--reference`; with
  `--reached-by <scss file>` only the pages a style change reaches), names any page that moved which the
  change wasn't meant to touch, and rewrites the whole set after approval, committed with the change.
  The set is all or nothing: a mirror with a page that can't be shot cleanly (an unresolved marker, a
  role the app doesn't have) gets no set, and Gate 3 names the page and carries on without the
  comparison (SPB-165 is a set that leaves such pages out).
- **The styling fast lane is Titan Time's.** After `blast` and the theme checks it runs
  `diff --reference --reached-by <scss file>`, Josh takes one look starting with the screens that moved,
  a moved screen `blast` never named stops the lane, and the set is rewritten after his next app run.
  Still off where `mirror.stylingFastLane` is `false`.
- **Port report.** New engine command `npm run port:report -- <Page>` (`scripts/port-report.mjs`)
  prints, from the page's latest port run: how it ran, its warnings, and what can't be reverted exactly.
  Gate 4 puts it in the decision report for every ported page, with the departures from the approved
  mirror filled in.
- **What a project does:** upgrade the mirror's engine and run `npm install`. Titan Time and WebCoQuote
  already have their own `scripts/diff.mjs`: the upgrade lists it, and `--take-suite scripts/diff.mjs`
  takes the suite's (same command). A mirror with no `baselines/` gets its set at its next Gate 3. The
  three sizes of check (quick, background, nightly) are SPB-164, not in this release.

## 1.11.3 (2026-11-04)

A hands-off phase no longer waits on a background command its session left running (SPB-163):

- A session that has written its result but stays alive (`claude -p` waits on a command started with the Bash
  tool's `run_in_background`, such as the mirror's shot daemon, until its 10-minute background limit) is ended
  about 10 s after its result, unless a new turn has started since (a background task's news alone isn't one). It
  counts by that result, and the phase's record in
  `<ticket>-run.json` gets `endedByRun` (seconds after the result; `null` when the session exited by itself).
- Each session now runs in its own Windows job object, so everything it starts is found when it ends, however
  briefly the shell that started it lived. The background command's whole tree (npm, node, Chromium) is stopped and
  named in `leftRunning`; before, it lived on unnoticed. Studio Pro, the review page server and hooks are still
  kept, and so is any `git` process (a hook's detached commit or push, which the job now finds).
- A session ended this way doesn't run its SessionEnd hooks. The suite has none; a project or personal one is
  skipped for that phase.
- Nothing for a project to do.

## 1.11.2 (2026-11-04)

`revive.mjs`, after a second review and a live run on a machine short of memory (SPB-114):

- It no longer refuses a Studio Pro that Josh opened from the Start menu. The one it stops is the lock file's
  pid, of the project's version, with this app's `.mpr` or no `.mpr` at all on its command line. 1.11.1
  required the `.mpr`, so it would have refused exactly the new-app first session it exists for.
- More checks before it closes anything, each of which now stops it with Studio Pro untouched:
  - the app open in another Studio Pro version (Josh closes that one himself);
  - the port held by something other than this Studio Pro;
  - too little free memory to reopen, counting what the frozen Studio Pro frees. In 1.11.1 it could close
    Studio Pro and then have the reopen refused for memory.
- Timings: 3 tries 20 s apart (was 30 s), force-stop after 20 s (was 30 s), reopen allowed 3.5 minutes. The
  worst case, about 9.5 minutes, now really fits the 10-minute command timeout.

## 1.11.1 (2026-11-04)

`revive.mjs` is safer, and only the new-app setup runs it on its own (SPB-114 review):

- It tries 3 times, 30 s apart, before it treats Studio Pro as hung, so a busy or still-loading one is left
  alone.
- It checks that the app could be opened again before it closes anything; a launch refusal now stops it with
  Studio Pro untouched.
- It stops only the Studio Pro whose command line names this app's `.mpr`, never one that happens to reuse
  a dead lock file's pid.
- In a hands-off run it reopens this workspace, even with another `MENDIX_WORKSPACE` set.
- Its worst case fits a 10-minute command timeout.
- 1.11.0 said to run it before retrying any timed-out call. That is withdrawn: outside the starter's setup,
  run it only when Josh asks, because it force-stops Studio Pro.

## 1.11.0 (2026-11-04)

A Studio Pro that has stopped answering is restarted by itself (SPB-114).

- **New `open-studio-pro/scripts/revive.mjs`** (`node revive.mjs [--workspace <dir>] [--dry-run]`): checks
  that the workspace's Studio Pro still answers on its port and prints `answering` at once when it does.
  When it doesn't, it closes that one Studio Pro (found by the app's `.mpr.lock`), force-stops it after
  30 s, and opens the app again on the same port: with `open-studio-pro.ps1`, or in a hands-off run with
  the run's own launcher and arguments. A running session's connection picks it up by itself, with no
  `/mcp`. Anything unsaved in that Studio Pro is lost; writes over the connection are already on disk.
- `tested-limits.md` records 11.12.6 going silent after a new app's third module creation: seen twice,
  never reproduced on purpose in about 60 tries.
- Nothing for a project to do. Run `revive.mjs` before retrying a connection call that timed out.

## 1.10.0 (2026-11-04)

A project can name the side repositories where Claude commits and pushes without being asked
(SPB-137), and the git guard closes gaps every project had.

- **New setting `git.freeRepos`:** folders inside the workspace, each the top of its own git
  repository. There a change goes through instead of asking only when the whole command is plain
  `git -C <that repo> ...` statements (nothing else: no variables, pipes, brackets, redirection, folder
  changes or other programs; joined only by `;` or `&&`), the only top-level option is that one `-C`,
  and each statement is one of:
  - `add` (paths, `-A`, `-u`);
  - `commit` with `-m`, `-a`, `-q` and nothing else;
  - `push [-u] <remote> [<branch> | HEAD:<branch>]`, where the remote is one of the repo's own and its
    push address is a network one;
  - `checkout -b|-B <name> [<start>]`, `switch -c|-C <name> [<start>]` or `switch <existing branch>`.

  Everything else still asks, as before. An entry that is the workspace itself, a plain folder, outside
  the workspace or a Mendix repo frees nothing, and a repo whose own config or `.git` folder sends its
  working tree, refs or objects elsewhere (`core.worktree`, a `commondir` file, borrowed objects, a
  linked `.git`, `refs` or `objects`) isn't free. In PowerShell, a quoted argument ending in `\` or a `"` inside single
  quotes (which PowerShell 5.1 passes to git as more arguments than it shows) and `@` splatting are not
  plain. In either shell a quoted piece must be a whole word of its own (not `'a'b` or `a'b'`) and not
  empty.

  **What it trusts:** the listed repo's own files. The guard stops git mistakes; it isn't a sandbox. A
  link built with ordinary file commands (a junction in the working tree or deep inside `.git`), or an
  alias or hook written into the repo's config, can make a free git command write elsewhere, just as
  any non-git command could change those files directly. A free commit or push runs that repo's git
  hooks, as any git command does. Leave a repo out of the list if anything untrusted can write into it.
- **Refused in every project now:** `git checkout`/`switch` with `-f`, `--force` or `--discard-changes`,
  and `git restore` on a file without `--staged` (each throws away uncommitted work; they used to ask).
  Shortened and clustered forms count (`--f`, `--disc`, `-qW`, `--w`). A command whose text assigns
  `GIT_DIR`, `GIT_WORK_TREE`, `GIT_COMMON_DIR` or `GIT_INDEX_FILE` (`NAME=`, `$env:NAME`, `env:NAME`),
  quoted or not, is refused, since it can point git at another repo; use `git -C`. That includes a
  commit message or a search pattern that writes one that way.
- **Fixed:** git straight after bash `NAME=value` words or a bare prefix command (`env git`,
  `time git`, `command git`, `nice git`, `builtin git`, `sudo git`, `nohup git`, `exec git`) was never
  checked; it is now judged like a bare `git`. Prefix commands with options of their own (`nice -n 5
  git`, `env -i git`) are not yet; they and the other older gaps the reviews found are SPB-147.
  A subcommand is matched in its exact case, as git matches built-ins (`git Commit` runs an alias).
  PowerShell's curly quotes (“ ” ‘ ’) are now read as quotes, as PowerShell reads them; before, text
  between them could hide a git command from the guard.
- **What a project must do:** nothing, unless it wants the setting. Titan Time lists its end-to-end
  test repo and its mirror (`"git": { "freeRepos": ["tests", "ui"] }`), where its own rules already
  allowed this and its unattended e2e loop commits.
## 1.9.0 (2026-11-04)

The mirror's engine takes in what Titan Time, WebCoQuote and Ameristar changed in their own copies,
and works for apps on Studio Pro 11.12 and 11.15 alike (SPB-126; the sort Josh approved is
`planning/reviews/spb-126-sort.html`). Proven on copies of all four projects' mirrors.

- **No project's names in the engine.** Every engine file, comments and tests included, uses neutral
  examples; nothing names Titan Time, WebCoQuote, Ameristar or Brookfield, so a locked copy can go into
  any project. The role pages are shown as by default is no longer written into the engine.
- **One engine for 11.12 and 11.15.** Where the two versions differ (the error check's request shape, the
  container classes on outermost layout grids, three model key names, the file uploader's hidden box by
  widget version) both behaviours are kept behind a version switch (`src/model/mendix-version.ts`).
  Abilities seen only on 11.12 are listed in SPB-135 to recheck on 11.15.
- **New from WebCoQuote:** snippets drawn inside pages; sliding side menus; the stock Atlas layouts;
  group box, file manager, static image, navigation list and HTML element widgets; glyph icons;
  filters on a column that shows a linked item's value; conditional editability; planned roles and
  pick lists (`fixtures/data/*.proposed.json`, `mirror.plannedRoles`); the device class; the control bar
  starting folded (`?chrome=open` opens it); a port that sends nothing when nothing changed and refuses
  to reorder untouched parts of a page without `--allow-normalize`; same-named pages told apart by the
  app file's index; refusals to write pull, seed, port or oracle output inside the checkout.
- **New from Titan Time and Ameristar:** exact-case names on the sign-in page (as on the cloud; the mirror's own `?user=` link still ignores case, an exact match first); a combo box's error
  message; a new object's next running number; pages opened with their parameters, or the object in
  scope; screen-state helpers starting fresh on a new page; the flow translator's Cast object step.
- **A project keeps its own parts in its own files**, which an upgrade never touches and now adds as an
  empty starting copy when missing: `src/components/app/` (the app's widgets and their specs),
  `src/layouts/app/` (layouts, with `popup: true` for a pop-up layout, and snippets),
  `src/pages/app-lists.ts` (seeded pilots, hand-built pages, round-trip exclusions), `test/app-projects.ts`
  (the app's own test groups beside the suite's `unit`), the proposed data files, roles and domain index.
- **New settings** (`mirror.*` in `.claude/mendix-project.json`, see the README): `defaultRole`,
  `plannedRoles`, `corpusFolders`, `stylingFastLane` (false: no styling fast lane), `remote` (false:
  never add a remote or push), and `modules` / `extraPages` now listed. The tab title is the app's name.
- **Fixed:** the client's internal chunks are never pre-bundled by the dev server (a second copy made a
  Gallery filter fail on 11.12.2); a model with its own Anonymous role lists it once; the missing-widget
  stand-in also exports the widget's own name; page widgets inside a layout placeholder get the page's
  ids, so their role gates apply; a planned role named Anonymous never widens the guest's gates; the
  project's settings reach plain Node scripts too (`loadConfig()` sets them); a release that moves the
  client's system-texts or localization chunk only warns (the widget tests that import them fail), while
  the attribute-id and sorting chunks still stop the dev server; `pull-model --out` with no folder exits 2.

**What a project must do:** nothing until it moves its mirror onto the managed engine (SPB-102). At that
move: run `engine.mjs upgrade`, decide each listed file (the sort page covers Titan Time, WebCoQuote,
Ameristar and Brookfield as of 2026-11-04), then move the project's own layouts, widgets, page lists and
test groups into the files above and set its `mirror.*` settings. The moves made on the proof copies are
in SPB-126's Notes. A page whose widgets carry role gates may need its sample data to name the role it is
seen as (`pages.<Page>.defaultRole`), now that the gates apply inside layouts.

## 1.8.1 (2026-11-03)

A hands-off run no longer hangs when a phase leaves something running (SPB-113).

- **A phase ends when its session ends.** `run.mjs` moved on only once the session's output closed,
  so a process the session started and left running, such as the mirror's dev server, held the run
  for as long as it ran, with nothing on the review page or in the log. The kickoff now starts an
  unattended session through `session.ps1`, which writes the session's output straight to its log
  and returns when the session exits, and `run.mjs` waits for the phase's exit, not its output.
- **What a session leaves running is stopped and recorded.** `session.ps1` tracks the processes the
  session starts. When it exits, they get 3 seconds to end by themselves; the ones still running are
  stopped, with a line for each, which the run keeps as the phase's `leftRunning` in
  `<ticket>-run.json`. Studio Pro, the review page server and hooks (the suite's own, and any in a
  `.claude` hooks folder: an async hook such as the backup push can outlive the session), with
  everything they started, are kept and named as kept. A process started and orphaned
  in under two seconds can slip past the tracking; it can't hold the run up.
- **The kickoff finds `claude` in PATH order**, as typing it does: a `claude.exe`, or the one npm's
  `claude.cmd` runs. A `claude` that runs through node's `cli.js` (an old install) is refused; update it.
  The lines it prints reach the run as UTF-8.

**What a project must do:** nothing.

## 1.8.0 (2026-11-03)

The improvements Titan Time, WebCoQuote and Josh's own skills made separately are back in the suite
(SPB-112; the sort is `planning/reviews/spb-112-sort.html`). Each project gets them on upgrade; nothing
in a project changes until it does.

- **One launcher: `open-studio-pro`.** Opens the project's checkout in Studio Pro from its settings,
  without hands-off mode set up. `-WhatIf` prints what it would do. It refuses a checkout already open,
  any open Studio Pro of the same version, a model last saved by another version than
  `studioProVersion`, a port already listening and less free memory than `launch.minFreeRamGB`; it
  warns on a checkout off `branch` (a ticket branch never warns). After a launch it says to reconnect with `/mcp`, and when the
  connection doesn't answer it points at the log line and the Preferences fix. Hands-off runs share its
  steps and now get the version, port and memory checks too.
- **Model review:** where writes aren't saved by themselves (older than 11.12.6) the parent also hands over its change list (a claim the reviewer
  checks); the reviewer reads the server's own instructions first, says whether the change is saved,
  labels each finding live or disk, follows a change to pages using a changed snippet and users of a
  changed enumeration, checks date boundaries, references left behind and scaffolding left in the
  model, flags an access reduction reported as done where reductions aren't proven (only 11.15 is), and searches the test folder for a
  changed widget's selector. Level 1 and 5 say exactly what they cover.
- **Closing summary:** the change-block shape is the suite's own (`gate-7-summary/reference/block-shape.md`,
  with a REMOVED block), and a new after-commit mode answers "what changed for `<KEY>-<n>`" from history.
- **Lint toolkit:** `explore`, `snippet`, `validate-project` and `create-entity` are in, with paths and
  modules from settings; the ships-on rule `CONV010`; `lint.exclude` (default System) for every run and
  the register (`lint-register.mjs --command`); the catalog workaround when a guard refuses `mxcli exec`;
  mxcli's known misreads on 11.12.2; MPR001 against CONV004.
- **Smaller:** release notes match a ticket by its `EVIDENCE.md` when no summary was posted and keep the
  upper date bound; check-logs treats Critical as a Problem only in starter-style apps; the builder ports
  mirror pages only through the mirror's port command and states its end state (unsaved before 11.12.6);
  checkout-current notes that unsaved Studio Pro edits don't show; the first-write check and the doctor
  warn on a branch that is neither `branch` nor a ticket branch; screen-demo's `modal()` falls back to the page, plus grid helpers;
  next-ticket explains one `jira.server` per site; tested limits gain the snippet error-check refusal
  and one-remove-per-call.
- **New settings:** `branch`, `launch.args`, `launch.minFreeRamGB`, `lint.exclude`, and `cloud.subdomain`
  on the approved list.

**What a project must do:** nothing to upgrade. To use the launcher, set `studioProVersion` and `mcpPort`.
A project that lints sets `lint.enabled`. The project settings the sort found missing (ticket board,
Cloud app, identity) are each project's move onto the suite (SPB-102).

## 1.7.0 (2026-11-03)

Every session in a project on the suite starts with the suite's general rules, so they no longer have
to be copied into each project's `CLAUDE.md`.

- **Session start gives the session `core.md`**, whole, then the project's own lines under
  "This session". The core now holds, beside which rules win and the safety floor, the rules for
  working in the app, how work runs through the gates, and the working style. It stays under 5,000
  characters, and the whole output under 9,500 (Claude Code silently swaps anything over 10,000 for a
  short preview): when a project has many lines, the last ones are cut with a note, never the core.
  Every Mendix session now gets output at start, not only one with something pending.
  Session start now also runs after `/clear`, and a plan whose Status says cancelled is no longer
  reported as work in progress.
- **The starter's house style is the suite's**: `studio-pro-authoring/reference/starter-house-style.md`
  (model, security, start-up work, screens and styling), for a project with the new setting
  `conventions: "starter"`. Session start names it there. Unset for an existing project.
- **The rest moved into the skills that cover it**: the styling fast lane and the mirror's own-repo
  rule into `gate-3-mirror`; the standing rules for Cloud environments into `release-runbook`.
- **Nothing points at the old workspace manual any more**: the mirror engine's `CLAUDE.md`,
  `docs/port-procedure.md` and `npm run port` messages, `rules/naming.json` and the authoring
  chapters name the core, the house style or the project's own rules instead (`unit-tests.md`: the
  app may be run when `allowRunApp` is true). A test keeps it that way. The mirror engine changes
  reach a project's mirror at its next `engine.mjs upgrade`.
- **What a project gets:** the core at every session start. Its own instruction files still win
  where they differ. **Do this** (a project the starter made, such as Brookfield and Ameristar): set
  `"conventions": "starter"` (and `"naming": { "rules": "starter" }`, if not set) in `.claude/mendix-project.json`, then cut `CLAUDE.md` back to the
  project's own sections (name, purpose, where things are, where it differs). Only after loading
  1.7.0: an older suite doesn't give the core.

## 1.6.0 (2026-11-03)

The mirror's engine is the suite's, installed and upgraded as a managed copy, and locked.

- **The mirror template moved here from the starter** (`mirror/template`). `mirror/machinery.json`
  says which of its files are engine and which are only a new app's starting point (screens, sample
  data, generated pages and flows, layouts, menu, overrides). `package.json` is the project's, merged.
- **`mirror/engine.mjs`** installs or upgrades the engine in a project's mirror (`status`, `upgrade`,
  `check`), records the suite version and each file's fingerprint in the mirror's
  `.mendix-agentic/engine.json`, and never touches the project's own files. It refuses, writing
  nothing, when an engine file would replace a change the project made, and lists each one. In
  `package.json` it adds the suite's scripts and missing dependencies and never changes a version
  (the `mendix` package follows the project's Studio Pro version), listing each dependency the project
  pins differently from the suite. The `presync` and `engine:check` scripts are checked like engine
  files. An older suite can't overwrite a newer engine.
- **An edited engine file is refused**: `npm run sync` in the mirror runs `scripts/engine-check.mjs`
  first (also `npm run engine:check`), Gate 3 runs `engine.mjs check` before it starts, and session
  start names the file.
- **`upgrade-suite`** has a step for the mirror's engine after the suite.
- **What a project gets:** nothing changes in a mirror until `engine.mjs upgrade` runs there. A mirror
  the suite has never managed passes every check with a "not managed" note. **Do this** (when a
  project moves onto the suite): run `engine.mjs status`; Josh decides each listed file; then
  `upgrade`, `npm install` and the mirror's checks. Titan Time and WebCoQuote wait for SPB-126.

## 1.5.0 (2026-11-03)

Every part of the suite reads a project's settings the same way, with the approved defaults, and
the safety floor is written down and tested.

- **One settings reader** (`lib/settings.mjs`): the hooks, the skill scripts and hands-off runs all
  read `.claude/mendix-project.json` through it, with every default filled in. The README's table
  is the full list. `node lib/settings.mjs [field | steps | floor]` prints a workspace's settings.
  A value of the wrong kind falls back to its default, and session start names it (a hands-off run
  refuses instead).
- **The checkout default is `"main"` everywhere.** The hooks and several authoring scripts assumed
  `"app"` when `checkout` was missing; hands-off runs assumed `"main"`.
- **The workspace backup is opt-in: `"backup": { "autoPush": true }`.** It used to run wherever the
  project file existed. **Do this:** a project that wants the backup after every turn must set it
  (Brookfield and Ameristar have it set for them).
- **The naming check is opt-in: `"naming": { "rules": "starter" }`** applies the starter's rules
  (`rules/naming.json`), or name a rules file of the project's own, relative to the workspace. With
  none named, nothing is checked. It used to apply the starter's rules wherever there was no
  `workflow` block. **Do this:** a starter-built project that wants the check must set it
  (Brookfield and Ameristar have it set for them).
- **A project can leave out steps and rename them, in the sessions Josh drives too.**
  `"workflow": { "skip": ["plan"] }` drops the plan stop (Gate 1's approval is the go-ahead; the
  plan file is still written as the build's notes); `"mirror"` drops Gate 3. `workflow.steps` names
  any step, `understand` (Gate 1) included. Session start says the project's step order once.
  A `workflow` block with no `steps` no longer counts as "a project with its own way of working" in
  a hands-off run.
- **`workflow.roleScreens` defaults to `false`** for a project that doesn't set it, as approved
  (hands-off runs used to default it on). New apps from the starter set it on. **Do this:** a
  project whose hands-off runs should sign in as each role sets `"workflow": { "roleScreens": true }`
  (none does today: Titan Time and WebCoQuote set it off, and Brookfield and Ameristar have no runs).
- **`workflow.skip: ["mirror"]` also skips a hands-off run's Phase B**, whatever the plan says.
- **A setting given in the wrong shape is reported**, not silently replaced: `"backup": true` (not a
  block) or `"preflight": { "whenBehind": "never" }` falls back to the default and session start
  names it; a hands-off run refuses until it is fixed.
- **`review.planCritic: false`** stops Gate 2's plan critic; **`commits.ticketKey: false`** drops the
  ticket key from Gate 7's commit message. `jira.board` and `tests.unitFolder` are recorded but not
  read by any step yet.
- **`screenDemo.dir`** sets where demo videos go (default `Desktop\artifacts\recordings`).
  `cloud.environments.production` names production for `check-logs` (after `cloud.logEnvironment`).
- **Which rules win, and the safety floor**, are in `core.md` (SPB-111 puts it in front of every
  session). A test runs the floor hooks against a project file with every setting at its loosest,
  and the only exceptions are the named two: `autonomous.commitVia: "studio-pro"` and
  `preflight.enabled: false`. With the second set, session start says once that the first-write
  checks are off.
- **The workspace doctor** now also checks the local app's default port (8080) against the
  others.

## 1.4.0 (2026-11-03)

The whole workflow now comes from the suite, starting at Gate 1, with four ticket habits from
Titan Time and WebCoQuote.

- **The suite has its own Gate 1** (`gate-1-understand`): say back in plain words what will
  change, then stop for Josh's yes. A project no longer needs Josh's personal `gate-1` skill. The
  suite's copy is the original of the shared wording; the personal skill carries the same core
  between the same markers, and `test/gate-1-core.test.mjs` fails when they drift (on a machine
  that has the personal copy). The summary goes in the chat; `"gate1": { "output": "page" }` puts it
  on a local page with answerable questions instead.
- **Take my next ticket** (`next-ticket`): the first To Do ticket assigned to Josh, in board
  order, read in full with its comments, then Gate 1. **My tickets** (`my-tickets`): a read-only
  list by status. Neither ever moves, assigns or comments on a ticket. They read the board from
  `jira.site` and `jira.project`, and the connector from `jira.server` (default `"atlassian"`;
  WebCoQuote's is `"atlassian-webco"`) and optional `jira.cloudId`. "To Do" is every not-started
  status unless `jira.todo` narrows it to the board's column (e.g. the open sprint).
- **A bug's cause, one at a time** (Gate 2): one hypothesis with quoted evidence, what would
  disprove it and a confidence; when Josh disagrees, the next one is built from what he ruled out,
  never from trying fixes.
- **Limits on outward wording:** `"outward": { "forbid": [...] }` lists words that must never
  appear in anything posted or committed. A Jira or Confluence write with one in it is refused by
  the new `outward-wording` hook (and so is any such write while the project file doesn't parse),
  and a hands-off run refuses to commit a plan title with one, or to commit through git when the
  line git adds would break the list. Words match whole, any case, plurals and possessives
  included; `port*` matches any ending. The required `AI Generated Summary` line (or
  `outward.label`) is exempt. Josh's own note is never reworded for him. No list: nothing changes.
- **Ticket key in commit messages:** Gate 7 hands Josh the commit message with the key first, and
  the pre-commit check (step K, `commit-keys.mjs`) warns about commits on the ticket's branch
  missing it.

**What a project does:** nothing to keep working. To use the board skills, set `jira.site`,
`jira.project` and (if its connector isn't named `atlassian`) `jira.server`. WebCoQuote-style
wording limits need `outward.forbid`. A project whose `CLAUDE.md` names `/gate-1` can point it at
`mendix-agentic:gate-1-understand`; both still work.

## 1.3.1 (2026-11-03)

- **The authoring guide records the Data grid 2 trap as confirmed on 11.12.6:** a write anywhere
  else on a page strips design properties set inside a grid column's content (a hand-set one,
  re-tested with `probe-grid-styling.mjs`). Docs only; nothing for a project to do.

## 1.3.0 (2026-11-03)

Model-safety and workspace habits from Titan Time and WebCoQuote, now in every project.

- **Before a session's first model write (a Marketplace install included), the suite proves
  which app it is writing to**, from outside the app: the session's `mendix` server (local
  scope, `.mcp.json` or user scope, as Claude Code picks it) must point at `mcpPort`, the
  checkout's lock names a running Studio Pro, and Windows says that same process serves the
  port. A Studio Pro open on another app is refused. A project can
  add `identity.modules` and, if it already keeps one inside its app, `identity.marker`; the suite
  never writes into the app. `which-app.mjs` runs the same check by hand.
- **And that the checkout is the current version of the app**: `git ls-remote` against the
  server, read-only, with no sign-in prompt. Behind is refused (`preflight.whenBehind: "warn"`
  makes it a warning); a server that can't be reached asks Josh on each write until one he
  allowed has run. If the checks can't finish in time, Josh is asked rather than the write going
  ahead unchecked. `checkout-current.mjs` by hand.
- **Every page write is recorded and checked.** Before `pg_patch_page` the page is kept as a
  before-value record (`.claude/state/pages/`), with who could see each widget in the last build.
  After it, Claude is told what the write lost that the error check can't see: widgets,
  captions, bindings, actions, visibility settings, order, styling. `page-guard.mjs revert`
  prints the call that puts the page back exactly.
- **Data grid 2 styling:** a design property inside a Data grid 2 can't be written over the
  connection (it reports success and saves nothing; 11.12.2 and 11.12.6). Before a write to such
  a page the suite lists them; after, it reports any gone, for Josh to set by hand. The authoring
  guide carries the trap, and `probe-grid-styling.mjs` re-tests it on each Studio Pro version.
- **Who can see each widget** is compared at Gate 6, after the app has run on the change
  (`role-visibility.mjs check`, ported from Titan Time). It refuses a build older than the model,
  and a page it couldn't compare is NOT COMPARED (exit 2), never a pass.
- **One workspace health check:** `workspace-doctor.mjs` (ports, `.mcp.json` against `mcpPort`,
  no agent settings inside the checkout, which app).
- **A Gate 4 builder agent**, `model-builder`. Gate 4 records the documents in its brief
  (`gate-4-build/scripts/build-brief.mjs`) and the suite refuses a builder's write to any other.
  The ordinary shell routes around it (changing the brief, calling Studio Pro directly) are
  refused too; that stops a builder from widening its own scope, it is not a sandbox. A brief
  older than 12 hours (left by a build that ended early) no longer counts.
- **Fix:** a model write that one of the suite's hooks refused no longer counts as written, so
  it no longer holds the end of the turn for an error check.
- **The git guard allows `git ls-remote`** (read-only); with `--upload-pack` it, and `fetch`,
  ask first, since that names a program for git to run.
- **What a project must do:** nothing. A project that keeps a marker inside its app (Titan Time's
  `_instance-id.scss`) can name it in `identity.marker`; a project with agent settings inside its
  checkout will now hear about it from the doctor.

## 1.2.0 (2026-11-03)

Review and proof habits from Titan Time and WebCoQuote, now in every project.

- **You pick the review level after the build.** When the build is done, Claude recommends a level
  from what was actually built (not the plan's forecast) and waits for your pick. A hands-off run
  picks it itself and records the level and why, which the summary shows. A project that wants the
  old way sets `"review": { "pickLevel": "plan" }`.
- **The reviewer reads the ticket itself** (`work/tickets/<TICKET>.md`, which Gate 5 now writes
  when it isn't there) and says up front when the change deserves a deeper level than it got.
- **The review covers only what this ticket changed, worked out from history** (the ticket's
  commits since its base, the reflog, uncommitted work); anything else that changed is listed as
  not this ticket's instead of being reviewed as if it were.
- **The review also reads the changed code, theme, docs and deployment files** line by line, and
  skips that in one line when none changed.
- **It flags files that shouldn't ship** (backups, lock files, build output, screenshots) and agent
  settings that strayed into the checkout, and a file the ticket needs that won't ship.
- **After any security change it confirms existing anonymous access is still there**, with the new
  `studio-pro-authoring/scripts/anon-access.mjs`, which checks that every place naming an anonymous
  role at the ticket's base still names it (it doesn't compare what a surviving rule grants). A lost grant is a blocker.
- **Every review ends with a deploy checklist**, each item naming who does it and where, with
  "none" written out. The summary carries it.
- **A passing test counts only once it has been shown able to fail.** `run-unit-tests.mjs` has
  `--expect-red <tests>` for a run against a deliberately broken flow: `SHOWN RED` or `NOT RED`.
  Gate 6 and the pre-commit sweep require it for new and fixed tests; hands-off runs do it while
  building.
- **Lint keeps a register** of turned-off rules and accepted findings, each with its reason, at
  `lint.register` (default `docs/lint-register.md`), checked by
  `lint-toolkit/scripts/lint-register.mjs`, which also refuses to count a fast-mode or empty run
  as clean.
- **Proof on cloud dev** (`cloud-dev-proof`, off unless `"cloud": { "proofOnDev": true }`): after
  the push, `cloud-read.mjs wait` waits (GET only) until dev runs a build of the commit, then the
  evidence is gathered in a set order into one `EVIDENCE.md`. The dev environment is
  `cloud.environments.dev`, default `Development`.
- **The git guard allows `git merge-base`** (read-only) in the checkout, so a review can find where
  the ticket started.
- **What a project must do:** nothing to keep working. A project that lints adds its register
  (template in `lint-toolkit/reference/lint-register.md`); a Mendix Cloud project that wants proof
  on dev sets `cloud.proofOnDev`.

## 1.1.0 (2026-11-03)

- **Projects stay on a chosen version and hear when they are behind.** A project loads the suite
  from GitHub on the `release` branch and stays on the version it installed. At session start it is
  told when a newer release is out, and what the releases in between bring. The check runs in the
  background, so a session start never waits on GitHub, and a release is announced at the
  first session start after a background check has seen it, usually within about an hour. It is never moved without being asked.
- **Upgrading is one step:** the `upgrade-suite` skill (`--check` to preview) updates the project's
  install to the newest release, records it in `.claude/mendix-project.json` as `"suite"`, and shows
  the changelog in between.
- **What a project must do:** declare the `mendix-agentic` marketplace in `.claude/settings.json` as
  `{ "source": "github", "repo": "JoshNorris-Titan/mendix-agentic", "ref": "release" }` with
  `"autoUpdate": false`, instead of the laptop folder. On Josh's laptop this is already done for
  Brookfield and Ameristar Orion X, and the machine's marketplace record has been moved to GitHub.
  Re-running the install doesn't move an existing install. A machine whose record still names the
  folder needs the steps in `README.md`, *Moving off the laptop folder*.
- **Test copies** don't declare the marketplace. They start `claude --plugin-dir "<repo>\plugins"`, or
  use `"autonomous": { "loadPlugin": true }` for hands-off runs. Delete their entries by hand. Never
  run `claude plugin marketplace remove` for a test copy: it uninstalls the suite from every project.

## 1.0.0 (2026-11-03)

- **mendix-agentic, split from mendix-starter.** The repository (now `mendix-agentic`) holds two
  plugins: this suite, which every project turns on, and `mendix-starter`, which only creates new
  apps and needs this suite. Everything a project uses day to day stays here; new-app setup
  (`new-mendix-project`, the `scaffold-*` steps) and the `add-email`, `add-sso` and
  `add-token-links` add-ons moved to the starter. Skills, agents and workflows are now addressed
  as `mendix-agentic:<name>`.
- The unit-test runner (`run-unit-tests.mjs`, `find-affected-tests.mjs`) and the shared workspace
  and connection helpers moved into `studio-pro-authoring/scripts/`, since the suite's own scripts
  use them.
- The theme compile and check scripts (`compile-theme.mjs`, `check-theme.mjs`) moved there too:
  every project runs them after a style change, not only new-app setup.
- **`lint-toolkit`** (optional): the mxcli lint rules and command guides that Titan Time and
  WebCoQuote shared word for word, off unless a project turns it on.
- The naming rules (`rules/naming.json`) stay here for now so the naming check keeps working;
  making them a rule set a project chooses is studio-pro-box SPB-109.
- Versions below are mendix-starter's, when it was one plugin.

## 0.9.3 (2026-10-30)

- **A park leaves nothing on a shared server.** A ticket started on its own branch at main's commit
  has that empty branch deleted from the remote when it parks, and the checkout goes back to main.
  A branch started anywhere else is left alone. Parking twice no longer crashes.
- **A mirror with no remote** (WebCoQuote's, private) keeps its ticket branch on this computer:
  `commit.mjs` says `kept on this computer`, not a failed push, and a done run puts the mirror back
  on main.
- **`reference/run.md`:** every run starts the app once to catch deploy errors, even where the
  project has no unit tests; the plan's title is the commit message, so a project with rules on
  outward text writes it to those rules and commits through Studio Pro.
- `set-run-config.mjs` warns, rather than stops, the first time an app was never opened, and
  refuses settings saved under another spelling of the app's path. `setup.mjs` refuses an option
  it doesn't know or a missing value, instead of switching on with defaults.
- Proven on a disconnected copy of WebCoQuote (studio-pro-box SPB-089): a practice ticket ran from
  plan to a pushed `ticket/<id>`, the mirror's branch kept local, in 13 minutes. Known gap: converting a
  flow inside a folder (SPB-096).

## 0.9.2 (2026-10-30)

- **A batch of tickets, one after another.** A `--branch` start takes the checkout from the last
  ticket's branch back to main, brought up to date with the remote, and refuses while anything is
  uncommitted or the ticket's branch already exists. A done run closes Studio Pro so the next one
  can branch.
- **A project's own mirror and tests repos get the ticket's branch too** (`side-repos.mjs`). A
  mirror that is its own git repo is branched where it is (refused while it has uncommitted
  changes); new end-to-end tests go in a separate working copy of `workflow.tests` on
  `ticket/<id>`, so the person's own edits there are never touched. `commit.mjs` commits and pushes
  both after the app, never a pull request; a side push that fails is a `NOT PUSHED` line for the
  summary, not a failed run. A park puts them back; a done run leaves the mirror on main. Git there
  never asks for a sign-in.
- **`autonomous.runConfiguration`:** for an app with several run configurations, `open-app.ps1`
  makes the named one active before Studio Pro opens (`set-run-config.mjs`, changing only that one
  id in Studio Pro's settings, after a backup). Titan Time: "Configuration", the 8081 one with the
  unit tests' remote API.
- **`workflow.roleScreens: false`:** a project whose own verify step never signs in to the local
  app as each role skips `role-screens.mjs`.
- **Fixes from review:** `run-app.ps1` no longer counts a sibling checkout whose folder name starts
  the same; `convert-ui.ps1` scrolls the nearest scrolling ancestor of the module row.
- Proven on a disconnected copy of Titan Time (studio-pro-box SPB-095): a practice ticket ran from
  plan to a pushed `ticket/<id>` in the app and the mirror, with Titan Time's own workspace rules
  and hooks, in 12 minutes.

## 0.9.1 (2026-10-29)

- **Studio Pro 11.12.2 is proven** for the autonomous mode (`PROVEN_VERSIONS`), on a disconnected
  copy of Titan Time (studio-pro-box SPB-087): open and close, the model service (layouts,
  security, settings, Java actions, nanoflows, convert, scheduled events, task queues, private
  values), run and stop the app, the gate results, Studio Pro's own Commit and Push to a
  `ticket/<id>` branch with its metadata note, and park's refusal.
- **Fixes the proof found, for any big app.** `convert-ui.ps1` opens a module with the keyboard
  when its App Explorer row offers no expand (11.12.2), scrolls the explorer to find a document out
  of view (ignoring rows kept off screen), and scrolls back to the top before looking for the module.
  `run-app.ps1` watches every
  run-configuration port when there are several, counting a port only when this checkout's runtime
  holds it (another app may hold the other), prints the one that answered, and fails at once
  on Studio Pro's "cannot be deployed ... contains errors" box instead of waiting out the timeout.
  `sp-commit.ps1` refuses at once, closing its windows, when Studio Pro asks to sign in to the
  version control server, which only a person can do. The screen tools find Playwright in a
  project's own mirror folder (`workflow.mirror`).
- **`reference/run.md`:** role screens need the starter's one-account-per-role test accounts; a
  project without them checks screens as its own verify step says. Use the address
  `run-app.ps1` printed. A sign-in request at the commit parks.
## 0.9.0 (2026-10-29)

- **The autonomous mode fits a project with its own way of working.** A `workflow` block in
  `.claude/mendix-project.json` names the project's rules files, its mirror folder and which of its
  own steps does the plan, mirror, build, review, verify and summary; a run then follows those steps
  in place of the starter's gate skills, and the approval hook guards that mirror folder
  (`reference/run.md`). The starter's naming check stands aside in such a project. Without the
  block, nothing changes. For Titan Time (SPB-087).
- **The approval check binds only a hands-off run.** `kickoff.ps1` marks a run's sessions
  (`MENDIX_AUTONOMOUS_RUN`); the `require-approval` hook holds only those, so a session Josh drives
  by hand in a workspace with the mode on keeps the project's own gates, and never loads the run's
  settings. The check on approval lines a tool call writes itself still covers every session.
- **Hands-off runs may save, run and push where the project's own rules forbid it**, through the
  run's scripts only and only to `ticket/<id>` (`reference/run.md`); hand sessions keep the
  project's bans.
- **Two setup switches.** `--commit-via studio-pro` makes `commit.mjs` commit through Studio Pro's
  own Commit and Push by default (a project whose command-line commits break its deploys; the
  kickoff then refuses a run started without its own branch, rather than failing at the commit);
  `--load-plugin` has the kickoff load the plugin into the run's sessions only (`--plugin-dir`),
  for a workspace that doesn't enable it, so Josh's own sessions there never load it.
## 0.8.0 (2026-10-29)

- **New skill `autonomous`: a ticket runs with no person but two approvals.** Switched on per
  workspace (`autonomous/scripts/setup.mjs`, an `autonomous` block in `.claude/mendix-project.json`),
  a ticket runs from plan to a pushed `ticket/<id>` branch while Josh only presses Approve on a
  review page served on 127.0.0.1, for the plan and then the mirror. `run.mjs` runs Phase A
  (Gates 1–2), waits for the approval, continues the same session through Phase B (Gate 3, skipped
  when the plan says so) and Phase C (Gates 4–7, `commit.mjs`, the summary page); `kickoff.ps1`
  gets Studio Pro open and answering before each session. A step with no route parks the ticket:
  the checkout goes back to its restore point and the park shows on the review page. The
  connection's gaps are filled by Studio Pro's internal model service and UI scripts (layouts,
  security, settings, Java actions, nanoflows, scheduled events, private values, convert). Proven
  on Studio Pro 11.12.6 only; other versions, 11.15 included, are refused until proven
  (`config.mjs`). Moved here
  from studio-pro-box (SPB-011 to SPB-086), where it was built and tested.
- **New hook `require-approval`** (every tool): in a workspace with the autonomous mode on,
  refuses mirror and model writes until the plan (and the mirror) are approved on the review page,
  and any tool call that writes an approval line itself, hand-driven sessions included; it blocks
  if the mode's settings can't be read. Does nothing with the mode off.
- **New skill `deployment-summary`.** Finds every ticket a build on one Cloud environment carries
  that another (usually Production) does not — the builds from the Deploy API (`builds.mjs`,
  read-only), the commits between them, and each commit matched to a ticket by ID, named elements or
  date, since Studio Pro commit messages rarely name one. Josh picks the user-facing tickets; their
  screen-demo recordings go into one self-contained HTML page for management (`build-page.mjs`:
  each video embedded once, lengths filled in, zipped), checked by `check-page.mjs`, with the rest in
  a one-line list. Ported from Titan Time.

## 0.7.0 (2026-10-22)

- **new-mendix-project runs unattended.** One kickoff line (`/new-mendix-project <App> — <purpose>;
  overrides`) resolves every setting from the new `defaults.md`; nothing is asked mid-run. Josh's
  Studio Pro work comes in two sittings (`reference/manual-steps.md`): Sitting A as soon as the
  modules and roles exist, Sitting B at the end. Claude checks each item itself, runs the app
  itself, parks what is blocked and carries on, and uses background helpers for theme, docs and
  mirror work. Step 9 is skipped by default. From the five-auditor review of the Ameristar Orion X run.
- **Every step skill asks nothing**: workspace, model structure, security, Core module, theme,
  mirror and verification read their rows from `defaults.md`; their manual steps point at Sitting
  A/B items. The workspace step generates both private values into `.claude/state/`. The mirror
  step creates the private GitHub remote by default (`no remote` turns it off).
- **Error-check gate: parking.** `studio-pro-authoring/scripts/park.mjs <doc> --reason` moves an
  unchecked document to "parked"; the stop hook reports parked documents once instead of
  blocking, a clean check clears them, and session start lists them. The after-tool hook flags a
  stale checker (the same `Check ID` after a write).
- **New scripts** (`studio-pro-authoring/scripts/`, see `reference/scripts.md`): `read-unit.mjs`
  (model files on disk: layouts diffed against `scaffold-theme/reference/layout-specs/`,
  nanoflows, Java/JS actions, scheduled events; needs Node 22.5+), `app-run.mjs` (run or restart,
  fresh build, real port into `.claude/state/app-url`), `check-all.mjs`, `mf-build.mjs`,
  `ds-smoke.mjs`. `run-unit-tests.mjs` takes its URL from `app-run`.
- **New chapter** `studio-pro-authoring/reference/unattended-run.md`: one add per array per call,
  two-step builds, at most 4 documents per create, stale checker, retry budget then park.
- **Content fixes from the run**: `$currentObject` page→flow mappings; `DS_` flows with entity
  access off; access rules with every member (unverified on 11.15) and never `None` on
  non-persistent; roles created fresh, demo-user entries removed, `Atlas_Core.User` on business
  roles; the full 6b inventory in `accounts.md`; Java actions always Josh's; the test-proof
  endpoint recorded as proven; tested-limits rows for the 11.15.0 surprises.
- **compile-theme.mjs** reads theme order from the last build's source map (PASS / WARN / UNKNOWN)
  instead of the stale `deployment/sass`. **guard-git.mjs** understands Git Bash `/c/` paths,
  quotes, literal-once variables and sub-commands. **naming**: page exemptions are
  `Module.Page`, which the hook accepts; Core folder 905 Navigation in the rules.
- **Test-account password** reaches Claude as `MX_TEST_PASSWORD` when set, otherwise from the
  generated, gitignored `.claude/state/test-account-password` (screen-demo, the workspace manual,
  test-utilities).
- **Mirror**: layout components ship as templates (`add-layouts.mjs`), `seed:ds` gives flow-fed
  lists a sample binding, XPath `ends-with()`, `create-mirror.mjs --before-build`.
- **scaffold-model-structure** now clears out the new-app leftovers in step 3: Josh makes a stand-in
  home page `Main.Homepage`, then deletes `MyFirstModule` and the throwaway re-test module. The
  theme step deletes the stand-in once `<Theme>.Entry` is the home page. Step 6b no longer deletes
  `MyFirstModule`.
- **Theme pages live in Core.** Pages and nanoflows allow only their own module's roles and the
  theme module has none, so `Core.Entry`, `Core.NotFound`, `Core.SignIn` and `Core.NACT_FocusMain`
  go in Core `905. Navigation` (new folder), every Core role allowed. The theme module keeps
  styling, layouts and `JS_FocusMain`. Page-suffix rule exempts `Entry`, `NotFound`, `SignIn`.
- **Theme fixes from the first look (Ameristar Orion X):** the focus ring was invisible on inputs,
  buttons and links because Atlas's base rules (`input:focus, button:focus, .mx-link:focus`,
  `div[tabindex]`) out-rank a bare `:focus-visible`; `_base.scss` now uses element-qualified
  `:focus-visible` selectors. The sign-in page's Show button stretched to full width
  (`.signin-card .btn`); `_screens.scss` sizes it to its content.
- **scaffold-verification fixes (Ameristar Orion X, 11.15.0):** `run-unit-tests.mjs` no longer stops on
  the 400 "No testrun was started yet" a freshly started runtime answers; `TestProofHandler.java`
  accepts every loopback form (Windows sends `localhost` over IPv6, which the old exact-string check
  refused with a 404). First real run: 17 tests ran and passed, proven by the endpoint.
- **tested-limits** (11.15.0): Java actions cannot be created or changed over the connection; user
  roles cannot be renamed; same-call adds land reversed; Update security has no tool.

## 0.6.0 (2026-10-22)

- **screen-demo** skill (from WebCoQuote's mirror-only version, generalised): when Gate 5 closes,
  a headless browser signs in to the **local run of the real app** as each role the change
  touches (Core 996 test accounts, password from `MX_TEST_PASSWORD`), follows the plan's Demo
  path and records a captioned .webm to `Desktop\artifacts\recordings\<project>\<ticket>\`.
  Localhost only; paths from the workspace; Playwright from the mirror. Every sign-in is paired
  with a sign-out: measured on 11.15 (Ameristar Orion X), the local run allows 5 sessions at once,
  a browser closed without signing out keeps its seat, signing out frees it, and a restart frees
  all. Tests in `plugin/test/screen-demo.test.mjs`.
- **gate-5-review** closes by recording the demo; **gate-6-verify** takes its changed-screen look
  from the recording instead of signing in again; **gate-7-summary** lists the local video path
  (never posted); the **plan template** and **gate-2-plan** gain a Demo line; the workspace
  manual's gate table and **test-utilities** say how the password reaches Claude.

## 0.5.1 (2026-10-22)

- **gate-3-mirror** skill: Gate 3 (build in the mirror, hand over running pages, before/after
  screenshots and what the mirror cannot show) and the design loop, moved out of the mirror's own
  manual. The workspace manual's Gate 3 row points at it.
- **add-email** is no longer opinionated about how email is sent: the built-in Send Email activity
  or the Email Connector with templates is Josh's call per app, at Gate 2 of the ticket that adds
  email. The design reference stays written for the Email Connector, with what changes for the
  built-in activity.
- Plugin README.

## 0.5.0 (2026-10-22)

- **scaffold-mirror**: day-one UI mirror generated from the app's own model and compiled theme.
  The generic machinery is extracted from Titan Time into `skills/scaffold-mirror/template/`
  (no Titan pages, data, overrides or divergences; configuration from the workspace's project
  file). Read path proven on 11.15 against the Ameristar Orion X POC: generate 12/12 steps,
  widget comparison tests 580/580, disk-vs-Studio-Pro check 16/16 pages, stylesheet byte-identical,
  reach check, screenshots, dev server, port dry run READY. The port's write step is untested.
- 11.15 fixes in the template: build-version source, hashed client chunks, domain reads without
  attribute types, excluded pages, fixed-width layout grids, missing pluggable widgets shown as
  markers.
- Manual: the mirror section and the Gate 3 row (190 lines). A ported page needs its own
  `ped_check_errors`, since the error-check gate does not see the port script's write.

## 0.4.0 (2026-10-22)

Build-out of the remaining setup, add-ons and process pieces. None of the setup skills' write
paths has run on a real app yet; each marks what is unverified on 11.15 and lists Josh's
manual steps.

- **new-mendix-project**: the entry skill; runs the setup steps in order and records progress in
  `work/setup.md`.
- **scaffold-model-structure** and **scaffold-security** (L3, L4): modules, numbered folders
  (902 Email and 904 Access Links reserved for add-ons), conventions, project security, roles,
  access rules, minimal Account with AccountProfile, local accounts ready for SSO.
- **rules/naming.json** and the **naming-check** hook: refuses a new or renamed flow, enumeration,
  constant or boolean attribute that breaks a hook rule; fails open. A refused write leaves no
  ledger entry or restore point.
- **scaffold-core-module** (L5): scheduled-event time zone, Core constants, start-up flows,
  self-running migrations, guarded jobs, the status-change log with pruning, test utilities,
  logging convention, workspace registers.
- **scaffold-verification** (L7): Unit Testing module and safe settings, the local test-proof
  endpoint, first tests, `run-unit-tests.mjs`, `find-affected-tests.mjs`.
- **pre-commit-check** (no e2e, no mxcli; change set from `changes.json`; secrets check) and
  **check-logs** on a read-only personal access token.
- **scaffold-theme** (L6): own theme module with two-tier tokens, Atlas switched off with every
  optional exclusion switch, the Atlas bridge for Marketplace stylesheets, manual layout steps,
  WCAG 2.2 AA baseline, 11.15.0 widget-to-browser reference, render/compile/check scripts.
- **scaffold-environments** and **release-runbook**: environments doc, environment register,
  first-deploy hardening, read-only Deploy API reader, local runbook page.
- Add-ons **add-email**, **add-token-links** (needs add-email) and **add-sso**.
- **design-options** skill and the saved workflows `design-options` and `model-review` (Gate 5
  levels 4–5 and adjudication).
- **Auto-backup** refuses to push a commit not authored by the configured git user and reports it.
- Manual: model, security, runtime, screens, environments and proving sections (168 lines).

## 0.3.0 (2026-10-22)

Third build step: the gates.

- Skills `gate-2-plan` (plan file in `work/plans/` with requirements, documents, decision log,
  checks, review tier and level; plan critique for risk-surface changes; the "nothing open"
  shortcut still writes the file), `gate-4-build` (decision report; speak only when blocked; runs
  straight into review), `gate-5-review` (levels 1–5 from the plan; reviewers get the contract,
  never the reasoning; dismissing a finding needs evidence; adjudicator at 4–5), `gate-6-verify`
  (evidence or NOT RUN; Claude runs unit tests and looks at each changed screen as each role; no
  blind tests), `gate-7-summary` (three-way change-list reconciliation, one process lesson, post
  only the approved text, paste when no ticket system), and `handoff`. Gate 1 stays the global
  `gate-1` skill; Gate 3 arrives with the mirror.
- Agents `model-reviewer` (Titan Time's review checklist updated for 11.15 and the starter's
  rules; checks the build against the plan's requirements and documents; keeps project memory of
  recurring findings), `plan-critic` and `adjudicator`.
- Hook `guard-reviewers`: the three review agents can write only to their memory folder.
- Session start lists parked plans (Status not done).
- The workspace manual's gates section (87-line manual).

## 0.2.0 (2026-10-22)

Second build step: authoring.

- **studio-pro-authoring** skill: a 91-line front page (rules before and after every write, the
  never-list, traps, and a table of which Studio Pro skill and which starter chapter to open),
  16 reference chapters written against the live 11.15.0 schemas, and `tested-limits.md`
  recording what was tested on which version. Chapters defer to Studio Pro's own skills
  (served over the connection on 11.15) for mechanics and cover only where the starter
  differs. The 46-file Titan Time library is not carried over.
- **Handler guard** (11.15): `vc_commit` / `vc_push` through `execute_handler` are denied;
  `mendix_app` run/stop asks; a Marketplace install gets a restore point.
- **Error-check gate** understands 11.15's `ped_check_errors` filters (name prefix, type), so a
  filtered check clears only what it covered.
- **mendix-microflow-format** and **mendix-nanoflows** now ship in the plugin; the formatter
  reads the workspace's own port, and the mxcli batch script and fallbacks are dropped.
- Connection scripts: `mcp-call.mjs` (any tool, or the tool list), `probe-readonly.mjs`, and
  `probe-writes.mjs` (throwaway module; run only with Josh's approval).
- Connection re-test on 11.15.0, recorded in `tested-limits.md`: **writes save themselves**
  (disk and git change with no Ctrl+S); access can be reduced (roles and rules); snippets and
  layouts are refused on create; an access rule inside a new entity is silently dropped;
  running and stopping the app works. Front page and the workspace manual's golden rules
  rewritten to match.
- `allowRunApp` in `.claude/mendix-project.json` (true in the template, Josh's choice): when
  true, `mendix_app` run/stop no longer asks.

## 0.1.1 (2026-10-22)

First real run: the Ameristar Orion X POC workspace.

- Auto-backup: fixed a path bug that dropped the first character of the first changed file
  when git listed a modified tracked file first; stopped printing git's expected first-push
  error into the session.
- scaffold-workspace: Studio Pro downloads to `<App>-main` by default, so the skill now covers
  finding and moving the checkout safely; the trust dialog and the connection check (which
  runs in the app's own session) are spelled out; the version is the newest released, checked
  against Mendix's release notes.

## 0.1.0 (2026-10-22)

First build step: the workspace and the safety checks.

- **Git guard** (Bash and PowerShell): read-only git passes; any change to a Mendix checkout is
  denied; forms that destroy uncommitted work are denied everywhere; every other git change
  asks. Fails closed. Ported from Titan Time's guard-git.py to Node (Python through the pyenv
  shim cost 1.4 to 1.8 s per shell call on this machine).
- **Restore point before every model write**: `git stash create` of the checkout, logged to
  `.claude/state/checkpoints.log`.
- **Error-check gate**: each write's documents are recorded before the write is sent, cleared
  only by a clean `ped_check_errors` on those documents, and the end of a turn is held while
  any remain. Subagents are held only for their own writes. Blocks once per set of documents,
  then lets the turn end with a warning.
- **Write ledger**: after each write, one line on what is unchecked and unsaved; after a failed
  write, a reminder that a timed-out write can still land. Re-stated at session start and after
  compaction.
- **Workspace auto-backup**: commits and pushes the workspace at the end of every turn, in the
  background; skips files that look like secrets or are over 5 MB; never records the Mendix
  checkout, a nested repo or its own state even if the .gitignore is missing; refuses to run in
  a Mendix checkout.
- Verified in a real headless session with the plugin loaded: a `git commit` aimed at the
  checkout was blocked and the checkout was untouched.
- **scaffold-workspace** skill and its templates.
