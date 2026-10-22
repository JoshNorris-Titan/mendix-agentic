---
name: scaffold-workspace
description: Set up the workspace folder for a new Mendix app, the first step of the Mendix starter. Creates one folder that holds the Mendix checkout plus everything Claude needs (root manual, settings, Studio Pro connection, project facts), makes it a private auto-backed-up git repo, turns on the mendix-starter safety hooks for it, and pins it to the titan Claude account. Use when Josh says "set up a workspace for <app>", "start a new Mendix project", "scaffold the workspace", or when new-mendix-project runs its first step.
---

# Set up a Mendix workspace

One folder per app. The Mendix checkout sits inside it as its own repo; everything else (the
manual, settings, docs, the mirror's repo, project facts) lives in the workspace, which is a
private git repo that backs itself up at the end of every turn. Sessions always start in the
workspace root.

```
<Workspace>\
  .claude\settings.json          permissions (full autonomy except git), plugin enabled
  .claude\mendix-project.json    project facts the hooks read
  .mcp.json                      the Studio Pro connection
  CLAUDE.md                      root manual, under 200 lines
  docs\
  <checkout>\                    the Mendix app, its own repo, gitignored here
  mirror\                        the UI mirror, its own repo, gitignored here (later step)
```

The templates are in `templates/` next to this file. Replace every `{{PLACEHOLDER}}`.

## 1. Ask for what only Josh knows

Ask in one message, with a default for each:

- **App name** (`{{NAME}}`): the name the client uses.
- **One-line purpose** (`{{ONE_LINE_PURPOSE}}`): who uses it and for what.
- **Workspace location**: default `C:\Users\Josh\Mendix\<App name>`.
- **Checkout folder** (`{{CHECKOUT}}`): default `app`.
- **Where the app comes from**: a new app he creates in Studio Pro, or an existing Team Server
  app he downloads. Either way he does that step in Studio Pro (step 4); Claude never clones
  or moves a Mendix checkout.
- **Studio Pro version** (`{{STUDIO_PRO_VERSION}}`): unless Josh names one, the **newest
  released** version. Check it, don't assume it: read the Studio Pro release notes index
  (`https://docs.mendix.com/releasenotes/studio-pro/`) and the newest version's page for its
  latest patch, then compare with what is installed under `C:\Program Files\Mendix\`. If the
  newest release is not installed, say so and give Josh the Marketplace download link
  (`https://marketplace.mendix.com/link/studiopro/`) before going on; the app must be created
  on that version.
- **Connection port** (`{{PORT}}`): default the first free port from 7790 up that no other
  workspace's `.claude/mendix-project.json` or `.mcp.json` uses. Studio Pro's port is one
  global preference shared by every open Studio Pro, and from 11.13 it picks a free port by
  itself when the configured one is taken, so the real port is confirmed in step 6.

Refuse a location that already exists and is not empty, or that sits inside another git repo.

## 2. Ignore rules and line endings first

Before anything is committed and before the checkout exists, write `.gitignore` (from
`templates/gitignore`) and `.gitattributes` (from `templates/gitattributes`). The auto-backup
stages everything that is not ignored, so these two files must exist before its first run.

## 3. The workspace repo

1. `git init -b main` in the workspace. The git guard asks Josh first; that is expected.
2. Write `CLAUDE.md`, `.mcp.json`, `.claude/settings.json` and `.claude/mendix-project.json`
   from the templates. Leave `{{MPR}}` empty for now; step 4 fills it.
3. Turn the plugin on for this workspace, at project scope, so the settings travel with the
   repo:

   ```
   claude plugin marketplace add "C:\Users\Josh\Desktop\mendix-starter" --scope project
   claude plugin install mendix-starter@mendix-starter --scope project
   ```

   The marketplace is added from the local clone of the starter repo, so every workspace runs
   the starter's current files and a fix reaches all of them at the next session start. To pin
   a workspace to a released version instead, add the marketplace as
   `JoshNorris-Titan/mendix-starter#<tag>`; that needs a stored GitHub credential for the
   JoshNorris-Titan account, because plugin installs never prompt.
4. Create the private GitHub repo and set it as `origin`. It always pushes as
   JoshNorris-Titan, whichever GitHub login is active:

   ```
   GH_TOKEN=$(gh auth token --user JoshNorris-Titan) gh repo create JoshNorris-Titan/<repo> --private --description "<one-line purpose>"
   git remote add origin https://JoshNorris-Titan@github.com/JoshNorris-Titan/<repo>.git
   git config --local credential.https://github.com.helper ''
   git config --local --add credential.https://github.com.helper '!f() { test "$1" = get && echo username=JoshNorris-Titan && echo "password=$(gh auth token --user JoshNorris-Titan)"; }; f'
   ```

   The repo name is the app name in kebab-case. The first push happens at the end of the turn,
   through the auto-backup.

## 4. The Mendix checkout (Josh, in Studio Pro)

Tell Josh exactly what to do, then wait:

- **New app:** in Studio Pro, create the app with its project directory set to
  `<Workspace>\<checkout>`, on the version from step 1.
- **Existing app:** in Studio Pro, Download from Version Control (main branch) into
  `<Workspace>\<checkout>`.

Studio Pro's download dialog defaults to `C:\Users\Josh\Mendix\<App>-main`, so the app often
lands there instead (it did on the first real run, Ameristar Orion X). If Josh asks, move it:
find the newest `.mpr` under `C:\Users\Josh\Mendix`, confirm no Studio Pro window has that app
open (`Get-Process studiopro` window titles name the open app) and that it has no `.lock` file,
then move the folder to `<Workspace>\<checkout>`. Never move a checkout Studio Pro has open.

When it's in place, confirm the folder holds exactly one `.mpr`, write its file name into
`.claude/mendix-project.json` as `mpr` and into `CLAUDE.md`, and confirm `git -C <checkout>
status` shows a clean tree on main.

## 5. Pin the folder to the titan account

```
& "$env:USERPROFILE\.claude\skills\claude-account\claude-account.ps1" bind -Id titan -Path "<Workspace>"
```

If `bindings` reports the shim missing, say so and give Josh the `shim -Install` line rather
than installing it unasked.

## 6. Confirm it works

Report each check as passed, failed, or not run, with what it showed:

1. **Plugin loaded:** `claude plugin list` shows `mendix-starter@mendix-starter` enabled for
   this project. Until Josh starts `claude` in the workspace once and accepts the trust
   dialog, the workspace's permission settings are ignored; that click is his, never edit the
   trust flag for him.
2. **Git guard:** a `git commit` aimed at the checkout is denied (do not actually commit).
3. **Connection:** this check runs in the app's own session, because that is where the
   workspace's Studio Pro connection is loaded. With Studio Pro open on the app and its MCP
   server on, `list_modules` answers. The port preference is per Studio Pro version, so a new
   version starts on its own default; if `list_modules` does not answer, read the port Studio
   Pro actually bound (its status bar shows it from 11.13) and update `.mcp.json` and
   `mendix-project.json` to match.
4. **Backup:** run the backup once by hand for the first push (`echo '{}' |
   CLAUDE_PROJECT_DIR="<Workspace>" node "<starter>/plugin/hooks/auto-push.mjs"`), then
   confirm `git log origin/main -1` in the workspace shows it and `git ls-files` lists only
   workspace files, never the checkout.

Then tell Josh the next step is the authoring setup, and that a session for this app is
started with a plain `claude` in the workspace folder.
