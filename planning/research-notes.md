# Studio Pro box: research notes

These are the raw findings behind the three box-era research pages. Everything is written for any Mendix app in a workspace on the mendix-agentic suite (called mendix-starter until SPB-100).

**Where things are (SPB-108, 2026-11-03).** These notes moved from `C:\Users\Josh\code\_local\studio-pro-box` to `planning/` in the mendix-agentic repository. The box pages (`index.html`, `1-box-options.html`, `2-agent-tools.html`, `3-box-plans.html`), `spikes/` and `box/` stayed there as an archive with their git history, and so did the old tickets SPB-001 to SPB-096. So a `spikes/…` or `box/…` path below is in that folder. `tools/…` is `planning/tools/` here, and `run-app.ps1`'s helpers are now `tools/ui-automation.ps1` (a copy of `spikes/spb-015/common.ps1`).

**Goal (updated 2026-10-27):** set up a fully autonomous Studio Pro box. A ticket runs end to end on a Windows 11 cloud PC. The developer's only steps are approving the plan and reviewing the mirror, both on pages in their laptop browser served from the box over an ssh forward the way the merger box serves its pages. The box merges into `main` itself. Nothing is handed to the laptop. A step with no agent route parks the ticket and becomes a setup task.

- **Date:** 2026-10-27
- **Studio Pro version checked:** 11.12.6
- **Machine:** a Windows 11 Home dev laptop

Facts about Studio Pro internals come from reading the 11.12.6 install. Re-check them for any other version.

Six research agents fed into this: four on where the work should run, and two on unusual ways in. Each section marks what was **verified** and what was **inferred**.

---

## 1. Where the work runs

### Fixed constraints (verified)
- **Windows only for this workflow (the macOS beta wasn't considered).** Studio Pro has no Linux build, and CodeWeavers rates it "Installs, Will Not Run" under Wine. Mendix 11's system requirements list Windows 11 only (macOS in beta). They recommend 16 GB of RAM and warn that disk speed matters on virtual desktops.
- **MCP connection.**
  - Studio Pro serves MCP over HTTP through Windows' http.sys, registered as `HTTP://LOCALHOST:<port>/MCP/`.
  - It only answers when the Host header is `localhost`: `127.0.0.1` returns 400, and so does any other host.
  - So a reverse ssh tunnel (`ssh -R <port>:localhost:<port>`) works with an unchanged `.mcp.json`.
- **Starter hooks.**
  - All of them are Node scripts.
  - The restore-point hook runs `git stash create` on the checkout on disk.
  - `run-unit-tests.mjs` only accepts localhost.
  - `compile-theme.mjs`, `create-mirror.mjs` and the mirror's `src/config.ts` hard-code Windows paths to the Studio Pro install and its `dart.exe`.
- **The port.** `npm run port` sends page changes through MCP, so Studio Pro has to be running on the same machine. Its writes go around the plugin's write hooks, so run `ped_check_errors` afterwards.
- **The MCP port setting.** It is one preference per exact Studio Pro version: one row per version (`11.12.2`, `11.12.6`, …) in the `ModelerSettings` table of `%LOCALAPPDATA%\Mendix\Settings.sqlite`, holding a JSON blob with `McpServerPort`. Apps on the same version share one number. Apps on different versions are separate, with one exception: the first launch of a new version copies an older version's row, port included (`Upgrading settings from version '11.12.2'` in the 11.12.6 log). So 11.12.6 first came up on 7787, a port another app also used. Reset the port after installing any new version. Writing a version's row while a Studio Pro of that version is open is a race, because whichever writer saves last overwrites the whole blob. With none of that version open it is safe, and other versions' rows are untouched. Verified on SPB-011, 2026-10-27: 11.12.6 was set 7795 → 7796 → 7795 with Titan Time's 11.12.2 Studio Pro open during the first change, and its row stayed 7782 throughout. A running instance does not only bind at start-up: changing the port in Preferences moves its MCP server to the new port at once and disposes the old listener (11.12.6 log 10:34–10:35, 11.12.2 log 15:05–15:09). So a mid-session change silently breaks any `.mcp.json` still pointing at the old port. **Launcher (SPB-059):** `tools/open-app.ps1 -App throwaway|brookfield` refuses while any Studio Pro of that version is open, backs the file up, rewrites only that row's `"McpServerPort":N` text (proven byte-for-byte, nothing else in any row changed), launches, and confirms the `.mpr.lock` owner and an MCP `tools/list` on the port.
- **A session must start after Studio Pro answers (SPB-076).** A Claude Code session connects to the workspace's `.mcp.json` server once, at start. If Studio Pro isn't answering then, the session has no `mcp__mendix__` tools for its whole life, and opening Studio Pro afterwards doesn't bring them back. An interactive session also stops on an approval question for a `.mcp.json` server the workspace doesn't pre-approve (`enabledMcpjsonServers` in its `.claude/settings.json`); `-p` doesn't ask. **Kickoff:** `box/kickoff.ps1 -Ticket <id>` refuses a workspace whose `.mcp.json` has no server named `mendix` on the app's port, or (interactive only) whose settings don't pre-approve it. It then runs `start.mjs`, opens the app with `tools/open-app.ps1` (or reuses it if open), checks MCP with `mcp-ping.mjs`, and only then starts the session: in a new Windows Terminal window (a console started from a hidden shell, such as an agent's tool call, stays hidden, so without `wt.exe` it refuses), or with `-Print` unattended, its stream-json and hook events logged to `%LOCALAPPDATA%\spb-box\kickoff\<ticket>-<time>.jsonl`. Verified 2026-10-29 on SPB Starter from Studio Pro closed: 17 mendix tools, `list_modules` and `ped_check_errors` ran, and the box guard and the starter's `after-tool` hook fired.
- **The mirror on 11.12 (SPB-082).** 11.12.6's `ped_read_document` takes `documentType`, `documentName` and `paths` only, and rejects `depth`; its root lists entities and associations as `{ $QualifiedName, $Type }` stubs that must be read path by path. `pg_read_page` still takes `depth`. An 11.12 build has no `deployment/web/rollup.config.mjs` and no version in its chunk names; `deployment/variables.gradle`'s `mendixInstallDir` names the install. The starter's mirror template handles both since mendix-starter `df2d872` (asks `tools/list` for the arguments; falls back to `variables.gradle` beside built chunks). Verified on SPB Starter: generate 12/12, 580/580 tests.
- **The autonomous mode lives in the mendix-starter plugin (SPB-086, 2026-10-29).** Everything that was in `box/` (runner, kickoff, review pages and approvals, park, gate results, commit, merge, the no-person Studio Pro tools) moved to `mendix-starter/plugin/skills/autonomous/` with the approval hook in `plugin/hooks/require-approval.mjs`; settings come from each workspace's `.claude/mendix-project.json` (`scripts/config.mjs`, an `autonomous` block written by `setup.mjs`) instead of `box/config*.json` and `tools/apps.json`, and run state lives in `<workspace>/.claude/state/autonomous/`. Hands-off runs are refused on Studio Pro versions not yet proven (only 11.12.6 so far). `box/run.mjs` drives a ticket: Phase A (plan page), wait for the approval, then the same session continues through Phase B (mirror, unless skipped) and Phase C (build to commit and summary). Proven on SPB Starter with SPB-078: plan in 4 min, build to pushed `ticket/SPB-078` in 38 min, Josh's only input one approval, nothing parked. The `box/...` paths in the lines above are now the plugin's `scripts/...`.
- **The suite and the starter are two plugins (SPB-100, 2026-11-03).** The repository was renamed to `mendix-agentic` (`C:\Users\Josh\code\JoshNorris-Titan\mendix-agentic`, GitHub `JoshNorris-Titan/mendix-agentic`) and holds one marketplace with two plugins: the suite, `mendix-agentic` 1.0.0, which every project turns on, its skills, agents and workflows addressed as `mendix-agentic:<name>`; and the starter, `mendix-starter` 1.0.0, for new apps only. The starter's `plugin.json` declares the suite as a dependency, and installing the starter installed the suite in all four workspaces tried (`(+ 1 dependency: mendix-agentic)`). The `plugin/...` paths in the line above are now `plugins/mendix-agentic/...`. The starter runs the suite's tools through its own `scripts/suite.mjs`, because each plugin's `${CLAUDE_PLUGIN_ROOT}` is its own folder; Claude Code fills that placeholder in only when a skill is loaded, not when a skill file is read as plain text, as `new-mendix-project` reads its setup steps. Claude Code reads a directory marketplace live from its folder, but refreshes a cached plugin copy only when its version changes. Proven: SPB-079 ran hands-off on SPB Starter with only the suite on (plan in 7 min; build, review, proof and push in 27 min; gates 5 and 6 green), and a new 11.12.6 app made with `mx create-project` came out on the suite (the suite's git guard and naming check fired; the theme compile and checks ran through `suite.mjs`). Found on the way: a phase that leaves a process running, such as the mirror's dev server, holds the session's output open and `run.mjs` waits on it (SPB-113); 11.12.6's connection hangs after three `ped_create_module` calls in a row (SPB-114, seen before as SPB-077); and an unattended kickoff can't answer the workspace step's four permission prompts (SPB-115).
- **Projects stay on a chosen suite version (SPB-101, 2026-11-03).** Claude Code keeps one marketplace record per name for the whole machine (`~/.claude/plugins/known_marketplaces.json`), so projects can't pin different refs of `mendix-agentic`, and one laptop-folder declaration moves every project onto the folder. Real projects therefore all declare `JoshNorris-Titan/mendix-agentic` on a `release` branch that only moves at a release, and a project's version is its own project-scope install, which stays put until `claude plugin update` (recorded as `"suite"` in `mendix-project.json`). An update marks the old cached version for removal (`.orphaned_at`, removed after 14 days) only when no other project's install still uses it (tested on a scratch marketplace and on Brookfield and Ameristar). `claude plugin marketplace update` keeps the recorded source; replacing it takes `marketplace remove` + `add`, and the remove uninstalls the plugins in every project. A second dev listing in the same repo can't reach the shared plugin folders: plugin sources must start with `./`, and climbing paths and junctions are refused. Headless `claude -p` doesn't register declared marketplaces, and the CLI won't take a `file://` git source. Test copies load the repository with `claude --plugin-dir <repo>plugins`. GitHub is slow from this laptop (about 6 s to list tags; reading one file from a tag takes about 6 to 17 s even as a partial fetch), so the suite's session-start version check runs in a detached background process and reports what it found at the next start.
- **Review and proof habits ported into the suite (SPB-103, 2026-11-03, mendix-agentic 1.2.0).** On 11.12.6 the connection can't read or write project or module security (`ped_read_document` on `Security$ProjectSecurity` / `Security$ModuleSecurity`: "Unknown document type"), and it has no `execute_handler`, so `app-run.mjs` can't start the app there; `autonomous/scripts/run-app.ps1` does (the first start after opening can fail with the runtime's admin port refusing; a stop and start fixed it). Anonymous grants live in role fields of the model files: a page's or flow's `AllowedModuleRoles`, an access rule's `AllowedModuleRoles`, a widget's `ConditionalVisibilitySettings.ModuleRoles`, and the guest user role's `ModuleRoles` (`Security$ProjectSecurity`: `EnableGuestAccess`, `GuestUserRole`). `anon-access.mjs` compares them between a base and the disk (or `--to` a commit) in about 3 s for 150 changed documents; `System.User` is both a role and an entity, so only role fields count. A headless `claude -p --plugin-dir <repo>\plugins\mendix-agentic` session in a test copy runs the suite's gates for real: the level pick and a level-1 review on SPB Starter caught a planted secret in a theme file, a stray `.claude` in the checkout and another ticket's commit. Shown red on SPB Starter: inverting `SUB_Migration_HasRun` left `UT_SUB_Migration_HasRun_TrueAfterMarkApplied` green, because its setup calls the flow under test (SPB-118). `mxcli lint` builds a fast-mode catalog when its cache is stale and then reports nothing for the access-rule rules: on Titan Time's proof copy 1143 issues in fast mode, 1306 in full mode (163 access-rule findings); `mxcli -p <app>.mpr -c "REFRESH CATALOG FULL"` rebuilds it.
- **Model-safety and workspace habits ported into the suite (SPB-105, 2026-11-03, mendix-agentic 1.3.0).** Studio Pro serves the connection through Windows' HTTP listener, so `netstat` names pid 4 (System) for the port; `netsh http show servicestate view=requestq` (no admin needed) names the real `studiopro.exe` pid and its URL (`HTTP://LOCALHOST:7796/MCP/`), and that pid matches the checkout's `.mpr.lock` (`{"SessionId", "ProcessId"}`). That pair proves which app a port serves without writing into the app. Port settings are unreliable: WebCoQuote's proof copy opened on 11.12.2 with Preferences saying 7790 and the workspace saying 7787, and the listener showed 7782. A page as `pg_read_page` returns it (depth up to 200) carries text as `Pages$ClientTemplate` → `t:template` → `Texts$Text.translations[].text`, and design properties as `"option:<Name>"`, `"toggle:<Name>"`, `"compound:Spacing": {...}`; an unprefixed name is ignored on write. Inside a Data grid 2 a design property write reports `patched successfully` and saves nothing (11.12.2 and 11.12.6, `probe-grid-styling.mjs`); the toolbar's and empty message's existing ones survived an unrelated add on 11.12.2; the column-content strip WebCoQuote saw on 2026-10-15 needs one set by hand to re-test. A root replace from a `pg_read_page` record restored a page byte-exact after three writes (11.12.6). Hooks in a subagent get `agent_type` (`mendix-agentic:model-builder`), which lets the suite refuse a builder's write outside its brief; a refused call is still seen by parallel PreToolUse hooks, so before-write recorded it and the error gate blocked on a document never written, now fixed by recording refused `tool_use_id`s.
- **Gate 1 and the ticket habits in the suite (SPB-106, 2026-11-03, mendix-agentic 1.4.0).** The suite's `gate-1-understand` is the original of the core wording Josh's personal `gate-1` carries; both mark it with `<!-- gate-1 core: start -->` / `<!-- gate-1 core: end -->` and `test/gate-1-core.test.mjs` compares them on any machine that has the personal copy (both account folders' `skills/gate-1` are links to `~/.claude/skills/gate-1`). A headless `claude -p --plugin-dir <repo>\plugins\mendix-agentic --mcp-config <workspace>\.mcp.json` session reaches Titan Time's Jira through the `atlassian` server with no new sign-in; the connector takes the site's hostname as `cloudId`. `statusCategory = "To Do"` takes every not-started status, so `next-ticket` takes a narrower `jira.todo` where a board's column is narrower. A plugin hook whose matcher is `mcp__.*__(<tools>)` catches those tools on any MCP server, a local stdio stand-in included, and its deny stops the call before the server sees it (`reviews/spb-106-evidence/t3-outward-live.txt`). Seen on the way: a bug plan at Gate 2 didn't open the authoring guide, so it missed the known Data grid 2 styling strip as the cause (SPB-122).

### Example: one 16 GB dev laptop (verified with read-only WMI and process lists)
- 16 GB of LPDDR5 soldered to the board, so it can't be upgraded (MaxCapacity is 16 GB).
- Only 2–2.4 GB was free. The page file had peaked at 9.9 GB.
- The biggest users were 8 Claude sessions (about 4.9 GB private), Teams (1.6 GB), new Outlook (0.9 GB), Firefox (1.0 GB) and Slack (0.7 GB). Studio Pro idled at about 1.4 GB with its web views.
- Estimated Mendix working set: about 5–6 GB (inferred).

### Option A: stay laptop first
- $0.
- Cut back to 2–3 Claude sessions and close the office apps while doing Mendix work. That frees about 5 GB.
- Give the box only work that isn't Mendix.

### Option B: a box for specific jobs
- The one high-payoff job is a no-screen build and run on Linux.
  - MxBuild has a Linux x64 tarball for every version: `cdn.mendix.com/runtime/mxbuild-<version>.tar.gz`.
  - The Docker buildpack falls back to a trial licence. The trial's limits come only from forum posts.
- The mirror, critics and reviewers either need live reads over MCP or give little back.
- Use a separate box per employer or client, at $20–40/mo.

### Option C: hybrid (agent on the box, Studio Pro on the laptop)
- The tunnel works.
- The checkout has to be bridged with Mutagen sync or sshfs.
- The restore-point hook has to run on the laptop over ssh.
- The Linux paths in the scripts need patching.
- The laptop has to stay awake for Gates 4–6.
- 3–7 days of setup.

### Option D: everything on a box
A Windows 11 cloud PC. Prices checked 2026-10-27:

| Route | Monthly | Notes |
|---|---|---|
| Windows 365 Enterprise 4/16/128 | $66 | 256 GB is $75 |
| Windows 365 Business | about €70 | |
| Azure D4s_v5 with Windows 11 | about $140 + disk | Needs an E3/E5 licence |
| Windows Server VMs | | Unsupported |

- The Workflow app's daemon already supports Windows (named-pipe transport).
- **SPB-020 (2026-10-28):** `C:\Windows\System32\OpenSSH\sshd.exe` was present on this Windows 11 Home laptop (whether by default or from the optional OpenSSH Server feature wasn't checked) and runs as the user, with no service and no admin: `sshd -D -e -f <config>` with `ListenAddress 127.0.0.1`, a high port, public key only. Key login and `-L` forwards worked, and a login without the key was refused. **The Workflow app connects to a daemon over ssh on Windows (SPB-020, later the same day; the box's project was listed, no agent conversation was started):** a separate box daemon (`WORKFLOW_INSTANCE=spb020box`) and a separate client (`WORKFLOW_INSTANCE=spb020app`, its own `WORKFLOW_DATA_DIR` holding `hosts.json` with `relay: "set WORKFLOW_INSTANCE=spb020box&& …wf-daemon.exe relay"`) connected through the user-mode sshd on 127.0.0.1:22. The client listed the box's project and opened its forward, and the live daemon was never touched. With the user-mode sshd, a blank console tab appeared for the session (a service install wasn't compared). Josh already runs `ssh … merger-box "~/.local/bin/wf-daemon relay"` with forwards for 8800 and others, so the relay pattern works from a Linux box. Two Studio Pros of one version: the second gets no MCP server (`Port … is already in use`) until its port is changed in its own Preferences › AI › MCP Server, after which both answered (7796 and 7797). The shared setting read 7796 again after both closed, which fits each Studio Pro writing it back on close (inferred). The laptop had 0.5 GB available with two throwaway Studio Pros, WebCoQuote's and a running app.

---

## 2. Agent tools for Studio Pro-only steps

### What Studio Pro is built from (verified)
- The main window is WPF, using Actipro docking, Xceed AvalonDock and Eto.Wpf.
- It also has 11 `msedgewebview2.exe` processes with `--webview-exe-name=studiopro.exe`. Their user data is under `%LOCALAPPDATA%\Mendix\WebViewCache\<version>\<pid>\`.
- `studiopro.runtimeconfig.json` targets .NET 10 + WindowsDesktop. It does not disable startup hooks.
- `Mendix.Modeler.UIAutomation.dll` is only used by a tree control, so the canvases probably expose little to UI Automation.

### Routes
0. **A checklist you work through.** This is today's way of doing it.
1. **Settings files.** Covers the MCP port only, and only with no Studio Pro of that version open. It's the port route in use: `tools/open-app.ps1` (SPB-059).
2. **An extension of your own.**
   - Mendix's C# and web extensibility API.
   - Local extensions need `--enable-extension-development`.
   - The extension package version must match Studio Pro.
3. **Scripted UI automation.**
   - FlaUI or pywinauto for the WPF parts.
   - Playwright for the web views, attached with `connectOverCDP` after setting `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9222`.
     - **Tested on SPB-015 (2026-10-27, 11.12.6):** with `--remote-debugging-address=127.0.0.1` added, port 9222 answered (`Edg/152`), listening on localhost only and owned by that Studio Pro's WebView2. Ten panels are pages under one local component server (`http://localhost:<port>/component/<name>/`): maia-agent (Maia and MCP Settings), toolbox, extensions-overview, update-assistant, documentation, integration-pane, openapi-documentation, history-pane, call-hierarchy. Marketplace is `https://marketplace.mendix.com/link/idehome`. A panel's page appears the first time it opens. The page editor, Page Explorer, Changes, Stories, Best Practice Recommender, Connector and Widget Developer Console added no page within 6 s of opening, so are most likely native. `spikes/spb-015/findings.md`.
4. **Computer use (screenshots, mouse and keyboard).**
   - Claude Code's built-in computer use is macOS only.
   - On Windows it only exists in the Claude Desktop app, as an interactive research preview.
   - There are community servers, such as computer-use-omni and windows-computer-use-mcp.

### Corrections found along the way
- On 11.12.6, MCP can write `JavaScriptActions$JavaScriptAction`. Java actions are read-only over MCP. Menus, Navigation and Constants are writable. **Tested on SPB-017:** creating the action doesn't create its `.js`; `write_file /jsactions/<module>/actions/<name>.js` writes it and `read_file` returns it unchanged. A new page's layout can be set with the constructor's `layout` string in `ped_create_document` or with `layout` in a `pg_patch_page` root replace.
- MCP offers `install_marketplace_module`. **Tested on SPB-017:** it installed Unit Testing 10.0.7 with Studio Pro's existing sign-in. It needs the version id (the lookup tool belongs to Mendix's Marketplace MCP server, not this one) and the Marketplace display name. A wrong name returns `MODULE_NAME_MISMATCH` with `isError: false`. The install stages `vendorlib` jars in git and leaves `CE0463`/`CE6087` errors, which `mx update-widgets` and `mx rename-design-properties` clear (then `mx check`: 0). MCP answers `NO_PROJECT_OPEN` until the app has finished opening.
- **Running the app (SPB-021):** MCP has no run tool. `tools/run-app.ps1` presses Run › Run Locally / Stop by name and probes the app's URL (200 in about 19 s on the throwaway). A model error shows Studio Pro's "cannot be deployed… contains errors" message, which the script quotes back. A timed-out start keeps starting, so stop after a failure. The first run on a command-line-created app regenerates its action stubs.
- Time-zone fields are excluded from the C# extension API.
- **Where the Studio Pro-only steps stand (SPB-019, 2026-10-28):** layouts and security have a route (SPB-016), written, read back and kept after a reopen, but not yet run through `mx check` (SPB-041, SPB-042). Two cautions: model-access edits may miss what the editors add (unchecked for security), and the security level and user roles go through the undeclared `ModelAccessApi`, so they're tied to the pinned version. Scheduled events and queues are written but not yet valid by `mx check` (SPB-067). Nanoflows and Java actions have a route (SPB-068, below). Every other step has a route that was run or whose controls were mapped by script; the App Settings script itself (SPB-022) and its constants sub-dialog are still to come. The table on `2-agent-tools.html` names the ticket for each.
- **Nanoflows and Java actions (SPB-068, 2026-10-28):** the web extension's declared `NanoflowApi` and `JavaActionApi` create both (`createUnit`; a new nanoflow is empty and needs a start event, an end event and a flow added by `applyChanges`). Studio Pro's right-click Convert to microflow / Convert to nanoflow runs by UI script (`spikes/spb-068/convert.ps1`, which checks the swapped name in the App Explorer afterwards) both ways with no prompt; it renames the `NF_`/`MF_` prefix and makes a new document. Everything passed `mx check` with 0 errors, and the Java action's `.java` was written when the app was built; the app built and started (the action itself wasn't called). MCP can't read or find nanoflows (`ped_check_errors` does accept them), so they're read back through the extension. The C# `IJavaAction` is read-only, a dead end for creating one. Untested: converting a flow with actions or callers, and Java action parameters and return types (SPB-040).

### Unusual routes (from the two follow-up agents)

1. **Extension AI tools inside the existing MCP connection.**
   - What was read in the code:
     - `studioPro.ai.tools.registerTool` needs the permission `register-ai-tools`.
     - In `ide-client\maia-agent\main.js`, `createMcpServer` builds its tool list from the same registry Maia uses.
     - `ExternalAIToolRegistryApi` in `ide-client\ide-foundation\main.js` checks permission but not which client is calling.
   - The C# API includes `set_AfterStartupMicroflow`, run-configuration and constant-value add and remove, `IJavaAction`, `IAppService.TryImportModule` and `ILocalRunConfigurationsService`.
   - **Proven on SPB-012 (2026-10-27, 11.12.6, throwaway app):** a dev web extension's `spb_ping` tool showed up in the MCP `tools/list` next to `ped_*`, and an outside client's `tools/call` ran it and got `pong` back. Three conditions:
     - **The manifest declares the permission as required:** `"mendixComponent": { "permissions": { "register-ai-tools": true } }`. The value is "required". Studio Pro's Extensions pane (View › Extensions) lists only required permissions, so an optional one can never be granted there.
     - **The permission is granted.** Without it, `registerTool` throws "Permission denied to register tool with backend". The grant is stored per app and per Studio Pro version in `%LOCALAPPDATA%\Mendix\Settings.sqlite`, under `ModelerSettings` → `ProjectSpecificSettings.<mpr path>.ExtensionStatusSettings.Extensions.<id>.PermissionStates["register-ai-tools"] = { Required: true, Granted: true }`. It is written the moment the switch is flipped, survives a restart, and held after the extension's `main.js` changed, even though the stored Identifier is built from file timestamps. Presetting it from a setup script, with no click, is not yet proven (SPB-061). **But on both of SPB-016's launches (2026-10-27, about 23:43 and 23:54) spbping reported `granted:false` and the permission-denied error**, so the grant doesn't always hold.
     - **The MCP server is (re)started after the extension registers.** `createMcpServer` in `maia-agent\main.js` copies the registry's tools once, when the backend reports `serverStarted`, and ignores `toolsChanged`. At launch the server starts before app-level extensions load (about 30 s apart in the log), so a fresh launch never lists extension tools. Switching Preferences › AI › MCP Server › "Enable MCP Server" off and back on rebuilds the list. UI Automation commands did that with no person involved; they are saved as `spikes/spb-012/restart-mcp.ps1`, and making it automatic is SPB-060. The tool list is not filtered by client: `listTools` only checks the per-extension permission.
   - In code, get APIs with `getComponentFramework(componentContext).getApi("mendix.ExternalAIToolRegistryApi")`, imported from `@mendix/component-framework`. The `componentContext` passed to `loaded()` has no `getApi` of its own.
   - Side effect: tools from MCP servers that Maia itself connects to (here the Mendix Marketplace server) appear in the same list once the server is rebuilt.

2. **The internal ModelAccessApi.**
   - `Mendix.Modeler.WebEditors.dll` has `/model/operations` (setProperty, createElement, insertElement, removeElement, insertValue, removeValue), `/model/units` (create and delete documents of any type) and `/model/query`.
   - The only refusals found in its text: "Can not modify the 'System' module" and "Module rename in not allowed".
   - The document-type restriction is in Maia's JavaScript, not on the server.
   - **Proven on SPB-016 (2026-10-27, 11.12.6, throwaway app):** a dev web extension with no permissions gets it with `getComponentFramework(componentContext).getApi("mendix.ModelAccessApi")`. The framework adds the caller context, so the methods take `(type)`, `(unitId)`, `(operations)`, `(unitJson, containerId)`. It's registered in `ide-client\ide-foundation\main.js` and calls the web server above: `getAllUnitsInfoByType` → `GET /model/units?documentType=`, `loadUnit` → `GET /model/unit/by-id/`, `query` → `POST /model/query`, `applyChanges` → `POST /model/operations` then `PUT` the unit to save it, `createUnit` → `POST /model/units`, `deleteUnit` → `DELETE`. `@mendix/extensions-api@0.11.6-mendix.11.12.6` uses it but doesn't declare it.
     - The declared `LayoutApi`, `ModuleSecurityApi`, `ScheduledEventApi` and `QueueApi` are thin wrappers over it with the unit type fixed (`getUnitsInfo`, `loadUnits`, `createElement`, `createUnit`, `deleteUnit`, `applyChanges`). Nothing is declared for `Security$ProjectSecurity`.
     - Written and read back, still there after a reopen, and Studio Pro's Errors pane showed 0 both times (but see SPB-056's correction below): a layout with a placeholder (`LayoutApi`), a module role (`ModuleSecurityApi`), a queue (`QueueApi`), and through `ModelAccessApi` alone the security level (`CheckEverything`), a user role and a scheduled event. `ScheduledEventApi.createUnit` fails (500) on its own default element; the log blames a string that can't become a date, and the default `startDateTime` is `""`. A full unit (date, name, interval, microflow) works through `ModelAccessApi.createUnit`; the date alone wasn't isolated as the cause.
     - Writes reach disk at once (Studio Pro closed with no save prompt), except that `applyChanges` skips the save while the unit is open in an editor. The extension loads before the app does; calls return 400 until loading finishes.
       - **Correction (SPB-056):** `mx check` crashes on the queue (`QueueApi.createUnit`'s default `parallelismExpression: ""`) and rejects the scheduled event as the removed Legacy kind (`CE0190`; an 11 event needs a `schedule` element, not `interval`/`intervalType`). Studio Pro's Errors pane didn't show either, so check with `mx check`.
     - Still open: whether raw edits miss what the editors add. After the raw switch to Production, App Security's Module status grid was empty; a dialog switch wasn't compared.
     - The C# API (`Mendix.StudioPro.ExtensionsAPI.dll` and `.Internal.dll`, 359 public types between them) has no types for layouts, security, roles, scheduled events or queues, and `IUntypedModelAccessService` is getters only. `spikes/spb-016/findings.md`.

3. **Clipboard.** Works on 11.12.6 for pages (SPB-014, 2026-10-27, throwaway app). The format is written up in `spikes/spb-014/clipboard-format.md`.
   - **Not text, but just as editable.** Ctrl+C in the page editor puts two private formats on the clipboard: `Mendix Studio Pro 11.12.6 page editor`, a BSON document in the model's own shape (`$ID`, `$Type`), and `... page editor CacheID`, a 16-byte GUID. The BSON holds the **whole source page** plus `elementIDs`, the selected element(s). It round-trips byte-for-byte through Python's `bson`. The version is in the format name.
   - **The CacheID decides what pastes.** Studio Pro remembers one item, under the id of its last copy or paste. A matching id pastes that item and ignores the payload. Any other id pastes the payload, edits included. No id pastes nothing. So every written paste needs a fresh random id.
   - **Tested:** a changed caption, and an added `Forms$DynamicText` with fresh `$ID`s, a name, Heading 3 and its own caption, pasted into the page it came from. Studio Pro kept the name, render mode and caption as written, with 0 errors. Not yet tested: pasting into another page or a layout, other widget types, and building a payload without a copied template (SPB-049).
   - Earlier guess, now replaced: `Mendix.Modeler.WebFoundation.View.dll` has a `mendix.ClipboardApi` (`ClipboardTextSpec`, "unexpected schema"), so copy was expected to be text. Whether the page editor goes through that API on its way to the BSON formats wasn't traced.

4. **The hidden Command Window.** Dead end on 11.12.6 (SPB-013).
   - `Mendix.Modeler.CommandWindow.View.dll` contains `ExtractDeepCommands`, `ExtractToolbarCommands`, `ExecuteCommand` and `AddToolSearchBox`. The menu caption is "Command &Window".
   - **Tested on SPB-013 (2026-10-27, 11.12.6, throwaway app):** `HelpMenuItemsProvider` in `Mendix.Modeler.MainWindow.dll` builds the item with the shortcut Ctrl+Shift+P, then sets `IsVisible = false` unconditionally, with no flag or dev-mode check. It's missing from Help in normal, developer and automation mode. Ctrl+Shift+P sent to the main window (after clicking an App Explorer row) opens nothing in normal or developer mode, while Ctrl+G sent the same way opens Go To. Decompiled lines are in `spikes/spb-013/code-excerpts.txt`.
   - The routes instead: the named menu items (every menu is listed in `spikes/spb-013/normal-menus.txt`) and the Go To search (Ctrl+G), whose list shows documents and elements, App security among them. Searching it by script wasn't tried.

5. **Feature flags.** Tested on SPB-013 (2026-10-27, 11.12.6).
   - **They are start-up switches.** `Mendix.Modeler.MainWindow.dll` matches `^(--|-|/)enable-automation-mode$`; `--enable-dev-mode` and `--enable-automation-mode` both took effect when passed to `studiopro.exe`.
   - **`--enable-automation-mode`** (or the env var `MX_AUTOMATION_MODE=true`, same result) gives native WPF controls AutomationIds made from their labels, with spaces and punctuation dropped. On Preferences' General tab, elements with an id went from 5 (window chrome and spinner parts) to 62, or 26 distinct ids. Named: buttons (`OK`, `Cancel`, `Browse`, `HelpF1`), the drop-down (`Showstylingfor`), the path box (`Defaultappdirectory`) and the group boxes (`Autosave`). Long help texts get truncated ids (`Thenumber`). **Not named: checkboxes and tabs.** Checkboxes still expose their caption as their name; tabs don't even do that. The ids were identical across two starts. The main window becomes `StudioProMainWindow`, and toolbar buttons get ids (`Commit`, `Pull`, `Fetch`, `Structuremode`, `Goto`). Menus don't change. Because the ids come from labels, a relabel in a new release changes them; the pinned version covers that. Evidence: `spikes/spb-013/*-preferences.txt`, `*-uia.txt`.
     - **Dialogs mapped on SPB-015** (every tab and sub-tab, automation mode): in Preferences, App Security and App Settings every button and grid, and every edit box but two password boxes, has an id (`UserrolesGridControl`, `ConfigurationsGridControl`, `Afterstartup`, `Defaulttimezone`, `UIresourcesorderGridControl`, `MoveUp`, ...). Some ids repeat: App Settings' three `Select…` buttons are all `Select`. No tab or sub-tab has an id or name; select it by the text inside. Checkboxes go by caption, and a tick/untick round trip by caption held. Radio buttons never get an id: Yes/No pairs are named only `Yes`/`No`, tied to their question by tree order; App Security is mostly these, security level included (SPB-065). The configuration Edit sub-dialog (constants) wasn't dumped. Studio Pro's Commit was disabled on the throwaway because it saw no branch. **Fixed on SPB-064 (2026-10-28):** Studio Pro needs a full-path remote URL (a relative `../x.git` shows `(, , Git)`), and Commit's "Prepare commit" fetches `refs/notes/mx_metadata`, so a remote Studio Pro didn't create needs that ref. Its note per commit is JSON: `{"BranchName","ModelerVersion","ModelChanges","RelatedStories","isWebModelerCommit"}`. Prepare commit also asks for a username and password, even for a local folder remote. The commit dialog's `Message`, `Recentmessages`, `CommitandPush`, `Cancel` and both change grids have ids; the arrow beside Commit and Push doesn't. `spikes/spb-064/findings.md`. **Merging a command-line commit (SPB-027, 2026-10-28):** a commit made from the command line with no note merges into `main` cleanly through Merge Changes Here > Merge feature branch, and `mx check` passes. The merge ends with a bar "Merge complete…" whose Commit button concludes it. Three things stop the merge before it starts: the remote missing `refs/notes/mx_metadata` (fetch exit 128), any untracked file (exclude dev add-ons in `.git/info/exclude`; Studio Pro honours it), and Studio Pro's line-ending rewrite of `themesource/atlas_core/web/_generated-exclusion-variables.scss` on some launches. A branch not yet pushed shows as `(, , Git)`. `spikes/spb-027/findings.md`. **The box's own save and merge (SPB-025, SPB-043, SPB-045, 2026-10-28):** `box/commit.mjs` commits to `ticket/<id>` only, from the command line or through Studio Pro's Commit and Push (which adds Studio Pro's note); `box/merge.mjs` merges one ticket at a time through Studio Pro: Pull ("The app was updated." / "The app is already up to date."), Merge Changes Here, a conflict window "Detected conflicts while merging" whose Abort (then Yes) restores the last commit, and the merge bar's Commit to conclude. Studio Pro makes a two-parent merge commit even when a fast-forward was possible. Revert a Commit's Revision box is read-only; the commit is picked in Select…'s list. A message box left open stops Studio Pro from closing. **Writes reach disk late (SPB-026):** an MCP write's unit files land ~0.3 s after the call returns, the `.mpr` ~5 s after. **Model steps from outside Studio Pro (Group 2, 2026-10-28):** with `--web-server-port/-host/-access-token` at launch (`tools/open-app.ps1`, `modelPort` in `apps.json`), `POST /model/units {unitJson, containerId}` creates documents and `POST /model/operations` + `PUT` changes them. Operations: `setProperty` (primitives and single parts), `createElement` + `insertElement` for lists of elements, `removeElement {unitId, elementId}` (the package's own `targetId/propertyName/index` form is refused), `insertValue`/`removeValue` only for primitive lists. Theme order entries are `Settings$ThemeModuleEntry` elements. `ped_get_schema` over MCP gives each type's current shape (the extensions package's schema is older: no schedule types). An after-startup microflow must return a Boolean (CE0142). Converting a nanoflow that others call makes Studio Pro rewrite the callers to microflow calls. Studio Pro stages some changes in git's index, so restore with `git reset --hard`. Launches without `--enable-extension-development` delete dev-extension entries and grants, which are keyed by the .mpr path as typed. The four disable-* feature flags work as `--name` start-up switches. `box/` holds the tools; each reads back and checks Gate 4. App Security and App Settings open by double-clicking their App Explorer rows (DataItems); with security Off, App Security shows no tabs. `spikes/spb-015/findings.md`.
   - **`--enable-dev-mode`** adds a top-level DEV menu (`spikes/spb-013/dev-menu-DEV.txt`): Model › Save metamodel in JSON / Find element by ID / Show elements in model; Extension Loader › clear per-extension permissions and statuses; Core › Manipulate Feature Flags…. It adds no AutomationIds.
   - **The flag list** (DEV › Core › Manipulate Feature Flags…) has 104 flags, saved with descriptions in `spikes/spb-013/dev-feature-flags.txt`. Those that matter for the box:
     - `web-server-port`, `web-server-host`, `web-server-access-token` ("Access token (in GUID form) for the internal APIs"): an outside route to the internal model API in §2. **Proven on SPB-062 (2026-10-28):** with `--web-server-port=8797 --web-server-host=127.0.0.1 --web-server-access-token=<guid>`, Studio Pro listens on 127.0.0.1:8797 (through HTTP.sys, owner PID 4). An outside script with `Authorization: Bearer <guid>` read `/model/units` and `/model/query` (200) and wrote through `/model/operations` plus `PUT /model/unit/by-id` (202, on disk). No token, a wrong token, and `/api/access` all got 401; the network address was refused. `spikes/spb-062/findings.md`.
     - `disable-notifications`, `disable-mxassist-notifications`, `disable-run-pb-on-app-open`, `force-open-most-recent`: a quiet unattended start. SPB-063.
     - `webview-remote-debugging` (port 8910; `webview-remote-debugging-port` changes it): DevTools access to the web panes. Not needed: SPB-015 got the same access from the general WebView2 variable (§3 above).
     - `enable-maia-agent-dev`, `enable-agentic-maia`, `enable-pagegen-ped`, `enable-metamodel-extensibility`, `enable-database-connection-for-maia`, `enable-json-structures-for-maia`: present, not flipped. There's also a hidden Maia "model-dsl" toolset (`model_read`, `model_mutate`, `model_describe`), but MCP is hard-wired to the "progressive-element-discovery" toolset, so these don't change what the outside agent gets.

6. **Mendix command-line tools.** All of these need the app closed:
   - `mx dump-mpr --unit-type …` exports the model as JSON.
   - `mx export-security-overview`.
   - `mx module-import MPK MPR` adds a new module, and refuses a name that already exists.
   - `mx merge BASE MINE THEIRS`. **Tested on SPB-056 (2026-10-28, 11.12.6, scratch copies):** it merges into MINE in place. Changes that don't collide merge with exit 0, including new elements on both sides of the same document (`AutoResolved`). When both sides set one property it exits 2, lists the documents as `ManualResolutionRequired`, keeps MINE's values, and `mx check` then reports `CE0137 There are merge conflicts` until Studio Pro resolves them. `mx git-merge BASE MINE THEIRS BASE_COMMIT MINE_COMMIT THEIRS_COMMIT` is the git-conflict variant (untried). `spikes/spb-056/findings.md`.
   - `mx check [-j out.json] MPR`: errors with codes, exit 0 / 1 (errors) / 2 (warnings), no Studio Pro. Stricter than Studio Pro's Errors pane on SPB-056.
   - `mxbuild --serve` or `--target=portable-app-package`.

7. **A .NET startup hook.**
   - Set `DOTNET_STARTUP_HOOKS` before launching. It loads a DLL into Studio Pro, which then serves a named pipe.
   - Reaches internal commands and WPF controls.
   - Unsupported. Only workable on a pinned version.

8. **UI Automation patterns only.** Use Invoke, Toggle and Value (Value untested while locked), never mouse or keyboard input. These may keep working while the screen is locked or not drawn (inferred).
   - **Tested on SPB-018 (2026-10-28, laptop locked as a proxy for an undrawn desktop):** Edit › Preferences by Invoke, the "Enable autosave" checkbox by Toggle (read back each time), and Cancel by Invoke all worked while locked. Paste by Edit › Paste (Invoke) and by Ctrl+V had no effect while locked, and both worked in the unlocked control. A Studio Pro started while locked showed `OpenClipboard Failed (CLIPBRD_E_CANT_OPEN)` (its log also has an MCP-connection timeout at start-up), and its MCP model calls answered 400, even after unlock, until it was restarted. `spikes/spb-018/`.

9. **Windows 365 for Agents.**
   - Managed cloud PCs for agents doing computer use. Third-party sources say generally available around June 2026. Microsoft's own page still lists it as in development, so GA is unconfirmed.
   - `tscon.exe` is absent on Windows 11 Home.

10. **Low priority.**
    - mendixlabs/mxcli: alpha, writes the `.mpr` directly, tested against 11.6.
    - Model SDK: support stops at 11.8, and it needs an online working copy.
    - Harmony patching.
    - Microsoft UFO2.
    - Power Automate Desktop: unattended runs need Pro.
    - Windows agent connectors: preview only, and they don't reach Studio Pro.
    - WpfVisualTreeMcp: .NET 8, not tested on .NET 10.

### Keyboard paths (Mendix docs)
- F5 runs the app. Shift+F5 stops it.
- Ctrl+G goes to a document.
- Shift+F10 opens the context menu in the microflow editor.
- In the page editor, arrow keys move, Enter opens properties and Ctrl+Arrow moves widgets.

---

## 3. The setup roadmap (summary)

- **End state:** the box does Gates 1–7. The developer approves the summary and plan on a review page at `localhost:8800`, then reviews the mirror at `localhost:<mirror>`, both forwarded over ssh from the box's `127.0.0.1`. After a clean run the box merges into `main`.
- **Parking replaces the hand-off:** when a step has no route, nothing is pushed, the checkout resets to its restore point, and the park is shown on the review page as a setup gap.
- **Reaching the box (unverified):** Windows 365 has no public address, so ssh would need a private network such as Tailscale. An Azure VM has a public IP with the cloud firewall open for ssh only.
- **Stage 1 (about 3 days), proofs:**
  1. ssh in, with the Workflow app session over it.
  2. The mirror and `:8800` open in the laptop browser through the forward.
  3. The desktop stays drawn after disconnecting.
  4. The workspace runs unchanged on the box.
  5. F5 works from a script.
  6. Commits merge cleanly.
  7. One manual baseline ticket.
- **Stage 2 (6–9 days, about $75/mo):** the review page, the recorded approval, UI scripts, `box-commit` to `ticket/<id>` only, park and reset. About 70–80% of tickets are expected to run without parking.
- **Stage 3 (+8–12 days):** extension tools over MCP, the internal model API for layouts and security (route proven on SPB-016), clipboard layout paste, a scripted Studio Pro Commit, and Windows 365 for Agents if available.
- **Done when:** ten tickets in a row with nothing parked.
- **Merging into `main` (after the autonomy check):** catch the branch up through Studio Pro's Update, re-run the error check, unit tests and pre-commit check, then merge one ticket at a time. A conflict or anything red parks the ticket. Undo is a revert commit. If `main` deploys automatically, the project owner signs off on that before merging turns on.
- **Decided 2026-10-27:** Gate 1–2 approval goes on a review page. The box merges into `main` itself, switched on after the autonomy check. Until then it pushes to `ticket/<id>`.

---

## Sources
- Mendix system requirements: https://docs.mendix.com/refguide/system-requirements/
- Studio Pro MCP server: https://docs.mendix.com/refguide/studio-pro-mcp-server/
- MxBuild: https://docs.mendix.com/refguide/mxbuild/
- Docker buildpack: https://github.com/mendix/docker-mendix-buildpack
- C# Extensibility API (11): https://docs.mendix.com/apidocs-mxsdk/apidocs/csharp-extensibility-api-11/
- Web extensibility Tools API: https://docs.mendix.com/apidocs-mxsdk/apidocs/web-extensibility-api-11/tools-api/
- Model API with C#: https://docs.mendix.com/apidocs-mxsdk/apidocs/interact-with-model-api-11/
- ExtensionsAPI on NuGet: https://www.nuget.org/packages/Mendix.StudioPro.ExtensionsAPI
- Keyboard shortcuts: https://docs.mendix.com/refguide/keyboard-shortcuts/
- Platform SDK: https://docs.mendix.com/apidocs-mxsdk/mxsdk/using-platform-sdk/
- Model SDK release notes: https://docs.mendix.com/releasenotes/sdk/model-sdk
- Windows 365 pricing: https://www.microsoft.com/en-us/windows-365/enterprise/all-pricing
- Windows 365 for Agents: https://learn.microsoft.com/en-us/windows-365/agents/in-development
- Claude Code computer use: https://code.claude.com/docs/en/computer-use
- mxcli: https://github.com/mendixlabs/mxcli
- Windows-MCP: https://github.com/CursorTouch/Windows-MCP
- WpfVisualTreeMcp: https://github.com/faze79/WPFVisualTreeMcp
- UFO2: https://arxiv.org/html/2504.14603v2
- Trial licence limits (forum): https://community.mendix.com/link/spaces/deployment/questions/144483
