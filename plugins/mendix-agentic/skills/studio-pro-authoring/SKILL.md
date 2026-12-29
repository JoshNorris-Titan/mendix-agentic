---
name: studio-pro-authoring
description: How to change a Mendix app through the Studio Pro connection (the mendix MCP server) in a mendix-agentic workspace — the rules before and after every write, the traps, the 11.15 to 11.18 handlers Claude must not use, the 11.17 and 11.18 script tool, and which reference chapter or Studio Pro skill to open for each kind of change. Read this before the first ped_*/pg_*/lisp_run_script write of a session, and whenever a write, an error check or a connection call behaves unexpectedly.
---

# Changing a Mendix app over the Studio Pro connection

**On Studio Pro 11.17 and 11.18 there are no `ped_*` tools.** Every model read and write is a Lisp script sent to
`lisp_run_script` (pages keep `pg_*`). The rules on this page all still hold; for the tool and shape of each job
(find, read, schema, create, update, delete, error check, microflows) read `reference/studio-pro-11.17.md` first;
on 11.18 `reference/studio-pro-11.18.md` after it (what differs, and nanoflows and rules). "11.17" below means both,
except where 11.17.0 is named.

Front page only. Read it whole; open **one** reference chapter or Studio Pro skill for the
change in hand, not several. Facts marked with a version were tested on that version; the
current record is `reference/tested-limits.md`.

## Before the first write

0. **The server's own instructions come first.** Before the session's first `mcp__mendix__*`
   call (a read counts), read `mendix://studio-pro/system-prompt` with `ReadMcpResourceTool`
   (server `mendix`), if the server offers it. The server requires it; the core and the
   builder and reviewer agents say the same.
1. **Which app, and is it current: the suite checks before the session's first write.** It
   proves from outside the app that the connection's port is served by the Studio Pro holding
   this checkout (plus `identity.modules` / `identity.marker` when the project sets them), and
   that the checkout isn't behind the server, and that `.mcp.json` points at `mcpPort`. A wrong
   app is refused; a checkout behind the server is refused; with an unreachable server writes are
   refused until Josh types the words he is shown, which then covers the session's writes, a builder's too, while this
   Studio Pro stays open or until he presses Esc and sends only `no` or `stop` (in a hands-off run they stay refused). A builder refused for this
   reports why; to get the words, send again only the very write it was refused, nothing else. A check that fails or runs out of time refuses the write as
   well: try once more, then run the workspace doctor. Run it yourself any time with `scripts/which-app.mjs` and
   `scripts/checkout-current.mjs`; `scripts/workspace-doctor.mjs` checks the whole workspace.
   A Studio Pro left open on another app answers on the same port just as confidently, so reads are checked for that too: one
   refused with "this connection is another app" means what was read in the last few minutes can be that app's; read it again.
2. **Read Mendix's own skill for the document type.** Studio Pro 11.15 serves its skills over
   the connection: `read_file /skills/<name>/SKILL.md`. The chapter table below names the right
   one. Mendix's skills teach the mechanics; this skill's chapters say where the starter differs.
3. **Find before you create.** `ped_find_document` (11.17: `find-document`) for the name; if it exists, read and update
   it instead.
4. **Get the schema, every time.** `ped_get_schema` (11.17: `describe`) for each type you will create or add, in one
   call. Never shape a payload from memory or from an older read.

## Every write

- **Read before you update**, and update against what is there.
- **Send defaults explicitly where they matter.** Omitted properties take the *constructor*
  default, which can differ from what a read reports. A new access rule omitted
  `defaultMemberAccessRights` grants **ReadWrite** (11.15.0 constructor); always send `"None"`
  and read it back.
- **Any access rule create or change** follows `reference/security.md`, *Creating and changing
  access rules*: `access-rules.mjs plan` before the write, `access-rules.mjs check` (exit 0) after,
  and Josh's Studio Pro steps where the version refuses.
- **After the last write to a document, check it:** `ped_check_errors` on that document. The
  argument depends on the version: on **11.15.0 to 11.16.1**, `filters.documentNamePrefix` set to the
  document's qualified name (the module name for a domain model); on **11.12.2 to 11.14.0**, which refuse
  `filters` and `{}`, `documents: [{documentType, documentName}]` with the same name (an unknown
  name answers `Could not find`, which is not a pass); on **11.17.0 to 11.18.0**, the script command `(check-errors :type <Type> :document <Module.Name>)` (a prefix, case-sensitive: a wrong name answers "No problems found"); on any other version, or none set, read the
  tool's input schema. Both shapes, and the whole-app check some setup steps ask for (where the check takes `documents`,
  `mx check` through `scripts/mx-check.mjs`), are in
  `reference/expressions-and-errors.md` (QA's whole-app check is the local build instead). Detailed errors only come back for a single document. You get one fix attempt
  after a check; if errors remain, report them and stop. *Enforced: the turn cannot end while a
  written document is unchecked.* In an unattended run (`new-mendix-project`, or a batch Josh
  kicked off and left) the budget is two retries, then the document is parked and the run goes
  on: `reference/unattended-run.md`.
- **A timeout is not a failure.** A write that times out can still land. Re-read the document
  and classify what happened; never re-send blindly. When one after another times out, look for `WebView2 process failed`
  in `%LOCALAPPDATA%\Mendix\log\<version>\log.txt`: only closing Studio Pro and opening it again helps
  (what was seen: `reference/tested-limits.md`).
- **Format microflows** after structural edits with the `mendix-microflow-format` skill where the
  connection has the `ped_*` tools. Where it has `lisp_run_script` (11.17.0 on), Studio Pro lays microflows out: never set positions; call the flow's `layout` method instead
  (`reference/studio-pro-11.17.md`).
- **Page writes are checked for you.** Before each `pg_patch_page`, each `ped_update_document` on a page, and each script that changes a page, the suite keeps the page as a
  before-value record; after it, it reports what the write lost that the error check can't see:
  widgets, captions and what their `{1}` shows, bindings, actions and field events (who can see a
  button follows its action's security), editability, order, styling. Each finding must be what
  you meant; repair the rest at once. `scripts/page-guard.mjs revert <record>` prints the call
  that puts the page back exactly, touching only the parts that changed.
  Up to 11.15 any `pg_patch_page` also takes a page title's languages but `en_US`: send the calls the report prints for them, last (`reference/pages.md`).
  Widgets with no name can't be followed, which is one more reason to name every widget.

## Saving, committing, running

- **Writes save themselves on 11.12.5 to 11.12.9 and 11.15.0 to 11.18.0** (elsewhere, save after each change)**.** Every connection write reaches the disk by itself, most within
  2 s (the slowest seen took 12 s, on 11.16.0), so wait for it before reading the disk; there
  is no unsaved state to hand over and no Ctrl+S to ask Josh for. Disk matches the live model after
  each write. `/version-control/changes.json` lists what is changed but uncommitted. 
- **On every other version the suite saves; Josh is never asked.** (On 11.12.2 to 11.12.4, 11.13.0, 11.14.0 a write can stay
  in memory until a save.) On a version not tested to save by itself, or when `studioProVersion` isn't
  set, the after-write note names the unsaved documents and gives the save command: run it at once,
  after every write, `powershell -NoProfile -File "${CLAUDE_PLUGIN_ROOT}/skills/autonomous/scripts/save-app.ps1" -Mpr <checkout .mpr>`. It presses File › Save All in the Studio Pro that holds the checkout
  through UI Automation (under the input lock; Studio Pro may come to the front for a moment; it saves Josh's own
  unsaved edits too), falls back to Ctrl+S if that menu route fails or Save All is greyed out, and confirms the `.mpr`
  changed. If a dialog is open or the save isn't confirmed, name it in your report and carry
  on; never ask Josh to save. Each attempt is recorded, so the note doesn't repeat for the same writes.
  Save All greyed out means it has nothing it can save; the answer then gives the `-ForCommit` command, since which document
  Studio Pro still counts as unsaved can't be told without it (SPB-315). A document a model-service script changed while it was open in a tab
  is on disk, but Studio Pro still counts it as unsaved and asks before a commit, a run or closing. `save-app.ps1 ... -ForCommit`
  clears that just before a commit (it opens Studio Pro's Commit, answers Save and continue, and cancels the commit; SPB-301). It saves Josh's own unsaved edits too. A commit over the connection
  does this by itself, for the documents the suite's scripts changed only (SPB-328).
  `NOT SAVED: DISCONNECTED` (Remote Desktop closed or dropped) or `LOCKED` is different: nothing was confirmed on disk and
  the writes may be only in Studio Pro's memory. Stop anything that reads the disk (`mx check`, lint, a commit), tell
  Josh to connect to or unlock that machine, and save again once he has. Don't close Studio Pro.
  `NOT SAVED: BLOCKED-BY-PROMPT` is the same, with a Windows question on the screen: do what the line says, then save again.
- **Commit and push: on 11.15.0 to 11.18.0, call `vc_commit` then `vc_push` yourself; elsewhere use `vc.mjs`.**
  There the calls go through `execute_handler` (`{ name: "vc_commit", payload: { message: "<KEY>: <what>" } }`,
  then `{ name: "vc_push", payload: {} }`). The guard runs the suite's checks first and denies with the
  reason (the server ahead: use `vc.mjs`, which combines); afterwards the suite says from git whether the
  commit was made and the push reached the server. Tell Josh that. On any other version a direct call is
  blocked: commits and pushes go through the `version-control` skill (`vc.mjs`). Pull and branch changes
  always do. Neither needs an ask: commit and push a finished change once its review and checks are done.
  Never commit, push or pull the checkout with plain git. Helper agents don't commit; a hands-off run
  commits through its own `commit.mjs`.
- **Running and stopping the app is allowed** where the workspace allows it
  (`allowRunApp` in `.claude/mendix-project.json`; Josh's choice; otherwise it is refused): `execute_handler` with
  `mendix_app` and `{action: "run" | "stop" | "status"}`. Use `scripts/app-run.mjs`, which
  confirms a fresh build, retries a run that silently did not start and waits for the app to
  answer on its real port (on 11.15.0 `/app-logs/app.log` over the connection may be empty; on 11.12.2 it doesn't exist).
- **Never edit model files directly** with `write_file` or anything else; model changes go
  through `ped_*` and `pg_*` only.
- **Layouts work over the connection from 11.16, snippets from 11.17, nanoflows from 11.18**; never try them before that.
  11.16: `ped_create_document` and `ped_update_document` (`tested-limits.md`, *A full layout on 11.16.0 and 11.16.1*); later:
  `studio-pro-11.17.md`, `studio-pro-11.18.md`. On 11.15.0 snippets and layouts are refused on create and nanoflows are not
  addressable. Before then: snippets, the starter uses none; nanoflows, the `mendix-nanoflows` skill; layouts, the
  `mendix-layouts` skill (a scaffold page Josh pastes from).

## Traps

| Trap | What to do |
|---|---|
| Undo does not undo a connection write (11.12.2; untested on 11.15) | A restore point of the checkout is taken before every write; on 11.15 that is exactly the state before the write. Reverting is Josh's step with Studio Pro closed. Pages also get a before-value record the connection can restore (`page-guard.mjs revert`); for other documents, note the before-value of anything you change. |
| **Data grid 2 styling** (11.12.2, 11.12.6) | A design property on a widget inside a Data grid 2 (column content, filters, toolbar) can't be written over the connection: the write reports success and saves nothing. A write anywhere else on such a page strips the ones in column content (11.12.2 and 11.12.6). What a user reports: text in a grid lost its bold, colour or size after an unrelated change to the page. Before a write to such a page, the suite lists them; after, it reports any that are gone. Hand Josh that list (page, widget, value) to set in Studio Pro. A small change made with `ped_update_document` instead strips nothing (run on 11.12.2, 11.12.6, 11.15.0 and 11.16.1; `reference/pages.md`). Re-test per version: `scripts/probe-grid-styling.mjs`. |
| An access rule inside a new entity's `add` value is silently dropped (11.15.0) | Add the entity, then add each rule with its own `add` on `/entities/<i>/accessRules`, then read it back. |
| Removing access | As `access-rules.mjs plan` says for the version: in place on most, by retiring the rule on 11.12.2, 11.12.3 and 11.13.0 (`reference/security.md`). |
| 11.15 constructors are empty shells | An activity has no action, an end event no return value, a split no condition: create the outline, then set those at their own paths. |
| `parameters` on a read microflow are URL parameters | The real parameters are in `objectCollection/objects` (on 11.18 the read's own `parameters`; `urlSearchParameters` are the URL's). |
| Index arithmetic in `ped_update_document` | Indexes refer to the array as last read; the server reorders same-path operations. Never compensate by hand. |
| A popup's × rolls back the form behind it (11.15.0, Ameristar Orion X 2026-12-03) | A popup page that shares an unsaved object with the form behind it: set its close action (`popupCloseAction`) to its Go back or Close button, or the × rolls back the form. The default close cancels changes, and the error check sees nothing. |
| Mendix's skills assume Atlas, auto-add menu items and rewrite placeholder home pages | The starter overrides all three; see `pages.md`, `navigation.md`, `styling.md`. |

## Which chapter, which Studio Pro skill

| Change | Studio Pro skill (`/skills/…`) | Starter chapter (`reference/…`) |
|---|---|---|
| Anything, on Studio Pro 11.17 | the one the row below names (on 11.17 the microflow one is `microflow-common-auto-layout`) | `studio-pro-11.17.md` first, then the row below |
| Anything, on Studio Pro 11.18 | as on 11.17 | `studio-pro-11.17.md`, then `studio-pro-11.18.md`, then the row below |
| Nanoflows, and rules on 11.18 | on 11.18: `microflow-common`'s `references/nanoflows.md`, `references/rules.md` | the `mendix-nanoflows` skill |
| Microflow logic | `microflow-common`, `microflow-expressions` | `microflows.md`, `expressions-and-errors.md` |
| Validation, CRUD, batch jobs | `validation-microflow` | `validation-and-patterns.md` |
| XPath | `microflow-xpath` | `xpath.md` |
| Unit tests | `microflow-unit-testing` | `unit-tests.md` |
| Java / JavaScript actions | `javascript-action` | `java-actions.md` |
| Entities, attributes, associations, indexes | | `domain-model.md` |
| View entities, OQL | `oql-select` | `view-entities-oql.md` |
| Security, roles, access rules | | `security.md` |
| System module | | `system-module.md` |
| REST, JSON, mappings, imports | `data-importer-common`, `database-connector-common` | `integrations.md` |
| Pages, widgets | `page-gen-common`, `design-properties`, `glyph-icons` | `pages.md` |
| Tables | `page-gen-common` (its `datagrid.md` in standard Mendix mode) | `grid-tables.md`; in standard Mendix mode (`standardMendixMode: true`) `pages.md`, *Standard Mendix mode* |
| Navigation | `navigation` | `navigation.md` |
| App settings | | `app-settings.md` |
| Styling | `theming` | `styling.md` |
| Folders | `folder-structure` | `starter-house-style.md` (a project marked `conventions: "starter"`), else the project's own rules |
| The house style of a starter-made app: model, security, start-up work, screens | | `starter-house-style.md` |
| A run nobody is watching | | `unattended-run.md`, `scripts.md` |

## When the connection itself is the question

`scripts/which-app.mjs` proves which app the connection serves; `scripts/workspace-doctor.mjs`
checks ports, `.mcp.json`, and the checkout for agent settings that strayed into it (files the
project lists in `keepInCheckout`, any the checkout's git ignores, and, in a git checkout, a folder with no file in it, are shown, not warned),
and says whether Claude Code trusts the workspace and whether `trustWorkspace` opts it out (its own `false`, or a proof
copy, the throwaway or a `*-proof` copy, with it unset; still trusted while opted out warns).
`scripts/mcp-call.mjs <port> tools` lists the tools and their schemas;
`scripts/probe-readonly.mjs <port> <module>` re-runs the read-only part of the connection test.
`node "${CLAUDE_PLUGIN_ROOT}/lib/failures.mjs"` lists what has failed in this project before, most frequent first; when you
find a way round one, note it for the next session (`failures.mjs note <id> "<workaround>"`, `reference/scripts.md`).
Marketplace modules are read-only over the connection: `marketplace-update` lists and updates them. Moving the app to a newer
Studio Pro is `upgrade-studio-pro`.
After a Studio Pro upgrade, re-run the test and update `reference/tested-limits.md` before
trusting any version-tagged fact above.
