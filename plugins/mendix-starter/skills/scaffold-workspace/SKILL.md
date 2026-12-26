---
name: scaffold-workspace
description: Set up the workspace folder for a new Mendix app, the first step of the Mendix starter. Creates one folder that holds the Mendix checkout plus everything Claude needs (its own instructions file, settings, Studio Pro connection, project facts, the setup ledger with the resolved defaults, the two generated private values), makes it a private auto-backed-up git repo, turns on the mendix-agentic safety hooks for it, and pins it to the titan Claude account. Use when Josh says "set up a workspace for <app>", "start a new Mendix project", "scaffold the workspace", or when new-mendix-project runs its first step.
---

# Set up a Mendix workspace

> **Paths.** `${CLAUDE_PLUGIN_ROOT}` below is the **mendix-starter** plugin's folder (`plugins/mendix-starter` in the mendix-agentic repository, or `<cache>/<marketplace>/mendix-starter/<version>` when installed from Claude Code's plugin cache; the folder that holds this skill's `skills/` folder), even when this file is read as plain text rather than loaded as a skill. The suite's tools are run through the starter's `scripts/suite.mjs`, which is only there: never look for it in the mendix-agentic plugin.

One folder per app. The Mendix checkout sits inside it as its own repo; everything else (the
manual, settings, docs, project facts) lives in the workspace, which is a
private git repo that backs itself up at the end of every turn. Sessions always start in the
workspace root.

```
<Workspace>\
  .claude\settings.json          permissions (full autonomy except git), plugin enabled
  .claude\mendix-project.json    project facts the hooks read
  .claude\state\                 gitignored: hook ledger, checkpoints, the two private values
  .mcp.json                      the Studio Pro connection
  CLAUDE.md                      the project's own rules only; the suite gives the rest
  work\setup.md                  the run's ledger, resolved defaults at the top
  docs\
  <checkout>\                    the Mendix app, its own repo, gitignored here
```

The templates are in `templates/` next to this file. Replace every `{{PLACEHOLDER}}`.

## 1. Read your rows; ask nothing

Read the *Workspace and connection* rows from `new-mendix-project/defaults.md` and the kickoff
overrides:

- **App name** (`{{NAME}}`) and **one-line purpose** (`{{ONE_LINE_PURPOSE}}`) come from the
  kickoff line (`/new-mendix-project <App> — <purpose>`). No purpose given: use
  `Proof-of-concept app for <App>.` and list it under "Rename later".
- **Workspace** default `C:\Users\Josh\Mendix\<App>`; **checkout folder** (`{{CHECKOUT}}`)
  default `main`.
- **Studio Pro version** (`{{STUDIO_PRO_VERSION}}`): the newest release installed under
  `C:\Program Files\Mendix\`, checked against the release notes index
  (`https://docs.mendix.com/releasenotes/studio-pro/`) and that version's page for its latest
  patch. If a newer release exists than the one installed, record it in `work/setup.md` with the
  Marketplace link (`https://marketplace.mendix.com/link/studiopro/`) and carry on with the
  installed one. The app must be on the version recorded here.
- **Connection port** (`{{PORT}}`): first free port from 7790 up that no other workspace's
  `.claude/mendix-project.json` or `.mcp.json` uses. Studio Pro's port is one global preference
  shared by every open Studio Pro. From 11.13, says Mendix's 11.13.0 release note, it picks a free port by itself
  when the configured one is taken, so the real port is confirmed by check 3.

The workspace may already exist holding only the checkout (Josh created the app there at the
kickoff), and `.claude\state\portal` when Claude made the Mendix project from it; that is expected. Refuse a workspace that holds anything else, or that sits inside
another git repo: record why in the ledger and stop, because no later step can run.

## 2. The ledger and the resolved defaults

Create `work/setup.md`: the app name, the Studio Pro version, then the resolved defaults table
(every row of `defaults.md` with the kickoff's overrides applied, plus a line for any kickoff
phrase that could not be mapped). Below it, the step table (one row per step: passed, parked
with why, or failed) and a "Rename later" list (placeholder roles, objects, purpose). Every
later step records its result here.

## 3. Ignore rules and line endings first

Before anything is committed, write `.gitignore` (from `templates/gitignore`) and
`.gitattributes` (from `templates/gitattributes`). The auto-backup stages everything that is not
ignored, so these two files must exist before its first run.

## 4. The two private values

Generate both now, so Sitting B can paste them whatever happens later. From the workspace root:

```
node -e "const fs=require('fs'),c=require('crypto');fs.mkdirSync('.claude/state',{recursive:true});for(const f of ['unittest-password','test-account-password']){const p='.claude/state/'+f;if(!fs.existsSync(p))fs.writeFileSync(p,c.randomBytes(24).toString('base64url'))}"
```

32 characters each, so both pass the 15-character policy. An existing file is kept (resume).
Never echo, print or quote either value. `scaffold-verification` uses the first
(`UnitTesting.RemoteApiPassword`), `scaffold-core-module` the second
(`Core.CONST_TestAccountPassword`); Josh pastes both in Sitting B1.

## 5. The workspace repo

1. `git init -b main` in the workspace.
2. Write `CLAUDE.md`, `.mcp.json`, `.claude/settings.json` and `.claude/mendix-project.json`
   from the templates. Leave `{{MPR}}` empty until step 6 fills it.
3. Turn the plugin on for this workspace, at project scope, so the settings travel with the
   repo:

   ```
   claude plugin marketplace add "JoshNorris-Titan/mendix-agentic#release" --scope project
   claude plugin install mendix-starter@mendix-agentic --scope project
   claude plugin install mendix-agentic@mendix-agentic --scope project
   node "${CLAUDE_PLUGIN_ROOT}/scripts/suite.mjs" skills/upgrade-suite/scripts/upgrade.mjs --project "<Workspace>"
   ```

   The starter needs the suite and brings it: installing `mendix-starter` installs and turns on
   `mendix-agentic@mendix-agentic` as well. The second line installs the suite in its own right, so
   it stays if the starter is later turned off. (Brought in only as the starter's dependency, it
   is removed along with the starter.) The marketplace is the GitHub repo's `release` branch,
   declared the same way in every project (the suite's README, *Versions and upgrades*, says why),
   so the workspace gets the newest released versions and stays on them until it is upgraded. The
   last line records the installed suite version in `.claude/mendix-project.json` (`"suite"`). The
   install needs the stored GitHub credential for the JoshNorris-Titan account, because plugin
   installs never prompt. Never add the marketplace from the laptop folder: it would replace the
   GitHub one for every project on this machine. If `marketplace add` answers "already on disk",
   check `claude plugin marketplace list` shows it from GitHub
   (`JoshNorris-Titan/mendix-agentic`). If it names a folder, stop and tell Josh. The suite's
   README (*Moving off the laptop folder*) has the fix, and it uninstalls the suite from every
   project, so it's his call.
4. Switch the model service's settings on, from the workspace root (SPB-097):

   ```
   node "${CLAUDE_PLUGIN_ROOT}/scripts/suite.mjs" skills/autonomous/scripts/setup.mjs
   ```

   It writes the `autonomous` block into `.claude/mendix-project.json`: `app` (the app name in
   kebab-case) and `modelPort` (`mcpPort + 1000`), which make the suite's launches start Studio Pro's
   model service, and `reviewPort` (8810). It also pre-approves the `mendix` server and makes
   `work/tickets/`.

   A default id or port that is already in use moves on to the next free one. In use means: another
   workspace beside this one, or one listed on this machine, uses it (one whose settings don't read is
   avoided by its text), or a model-service token on this machine does. The output lists each move under `notes:`; record
   those in the ledger. A refusal (`REFUSED:`, nothing written) names the setting to fix.

   The suite's scripts that write through that service (`jobs.mjs` for the scheduled events, `restructure.mjs`
   for moves, `security.mjs`, `settings.mjs`) need both. Nothing here starts a hands-off run.

   Then mark this workspace's setup as under way, now, while the workspace is minutes old (SPB-132):

   ```
   node "${CLAUDE_PLUGIN_ROOT}/scripts/suite.mjs" skills/autonomous/scripts/setup-approval.mjs begin
   ```

   It needs no `.mpr` yet (step 6 brings that). It marks only a workspace that is evidently new: its own git
   repo (sub-step 1), not a shallow clone, not inside another repo, with nothing in it dated more than 24 hours
   ago. Run again, it keeps the first mark. The mark counts only for this folder, for 30 days from `begin` or the
   last `start`; `end` removes it. If it refuses, record why in the ledger and go on: the items that need setup's
   approval are parked, and the way through is Josh's (new-mendix-project, *Resume, never restart*).
5. Create the private GitHub repo and set it as `origin`. It always pushes as
   JoshNorris-Titan, whichever GitHub login is active:

   ```
   GH_TOKEN=$(gh auth token --user JoshNorris-Titan) gh repo create JoshNorris-Titan/<repo> --private --description "<one-line purpose>"
   git remote add origin https://JoshNorris-Titan@github.com/JoshNorris-Titan/<repo>.git
   git config --local credential.https://github.com.helper ''
   git config --local --add credential.https://github.com.helper '!f() { test "$1" = get && echo username=JoshNorris-Titan && echo "password=$(gh auth token --user JoshNorris-Titan)"; }; f'
   ```

   The repo name is the app name in kebab-case. The first push happens at the end of the turn,
   through the auto-backup.

## 6. The Mendix checkout (Josh's part of the kickoff)

Before the run, Josh creates the app in Studio Pro on the recorded version, with its project
directory `<Workspace>\<checkout>`. For an existing app, or one Claude made in the Portal (`new-mendix-project`, Kickoff), he uses Download from Version Control
(main branch) into the same folder. Claude never clones a Mendix checkout.

Find it: the folder holds exactly one `.mpr`. Write its file name into
`.claude/mendix-project.json` as `mpr` and into `CLAUDE.md`, and confirm `git -C <checkout>
status` shows a clean tree on main.

Studio Pro's dialog defaults to `C:\Users\Josh\Mendix\<App>-main`, so the app may land there
(it did on Ameristar Orion X). Move it only when no Studio Pro has it open (`Get-Process
studiopro` window titles name the open app) and it has no `.lock` file. Never move a checkout
Studio Pro has open. If it is open, or there is no checkout at all, finish every other part of
this step, record "waiting for the checkout" in the ledger and stop: nothing after step 1 can
run without it.

## 7. Pin the folder to the titan account

```
& "$env:USERPROFILE\.claude\skills\claude-account\claude-account.ps1" bind -Id titan -Path "<Workspace>"
```

If `bindings` reports the shim missing, record it in the ledger with the `shim -Install` line
rather than installing it unasked.

## Checks

Report each as passed, failed or not run, with what it showed, in `work/setup.md`:

1. **Plugin loaded:** `claude plugin list` shows `mendix-agentic@mendix-agentic` and
   `mendix-starter@mendix-agentic` enabled for this project. Until Josh starts `claude` in the workspace once and accepts the trust
   dialog, the workspace's permission settings are ignored. That click is his (kickoff); never
   edit the trust flag for him.
2. **Git ask rules:** `.claude/settings.json` lists the suite's twelve git ask rules in
   `permissions.ask`, and none of them in `permissions.deny` (the upgrade in step 5 writes them; the
   workspace doctor's *git ask rules* section says ok). Do not try one of the commands to prove it: it
   would be refused until Josh types a yes.
3. **Connection:** runs in the app's own session, where the workspace's `.mcp.json` is loaded.
   With Studio Pro open on the app and its MCP server on, `list_modules` answers. The port
   preference is per Studio Pro version; if `list_modules` does not answer, read the port Studio
   Pro actually bound (its status bar shows it from 11.13) and update `.mcp.json` and
   `mendix-project.json` to match. If this session was started outside the workspace, record
   "not run: start `claude` in <Workspace> and run `/new-mendix-project` again; it resumes from
   the ledger" and stop.

   Then the **model service** (SPB-097). The Studio Pro Josh opened at the kickoff has none, so it is
   reopened once through the suite, now, before Sitting A, while nobody is working in it:

   ```
   node "${CLAUDE_PLUGIN_ROOT}/scripts/suite.mjs" skills/open-studio-pro/scripts/revive.mjs --model-service
   ```

   It prints `answering: … model service answering on <modelPort>` when both answer, and otherwise
   closes that Studio Pro and opens the app again on the same port with the model service (usually a few
   minutes, at worst about 52; run it as a background command and wait). A new or freshly downloaded app has nothing
   unsaved. If it refuses or still has no model service, record that in the ledger and go on: the
   scripts that need it park their items (Sitting B6). Then record setup's approval for its model writes:

   ```
   node "${CLAUDE_PLUGIN_ROOT}/scripts/suite.mjs" skills/autonomous/scripts/setup-approval.mjs start
   ```

   `start` counts the mark step 5.4's `begin` made (SPB-132), however long this check waited for the checkout;
   a workspace that only has a ledger never gets setup's approval. Only step 5.4 runs `begin`: this check, a
   resume and the final pass run `start` alone. If `start` refuses with "setup isn't under way here" (5.4's
   `begin` refused or never ran), record it in the ledger and go on as for no model service; the way through is
   Josh's (new-mendix-project, *Resume, never restart*).

   Josh starting `/new-mendix-project` is that approval. It covers only this app's setup: it ends at
   `setup-approval.mjs end` after the final pass, after 24 hours (a resumed setup runs `start` again),
   and the moment ticket work starts; a hands-off run never takes it.
4. **Backup:** run the backup once by hand for the first push (`echo '{}' |
   CLAUDE_PROJECT_DIR="<Workspace>" node "${CLAUDE_PLUGIN_ROOT}/scripts/suite.mjs" hooks/auto-push.mjs`), then
   confirm `git log origin/main -1` in the workspace shows it and `git ls-files` lists only
   workspace files, never the checkout or `.claude/state/`.
5. **Ledger and private values:** `work/setup.md` has the resolved defaults table; both files
   in `.claude/state/` exist and are 32 bytes (check sizes, never contents).
