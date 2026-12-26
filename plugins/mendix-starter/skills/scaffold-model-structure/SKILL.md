---
name: scaffold-model-structure
description: Set up a new Mendix app's model architecture, step 3 of the Mendix starter — the three custom modules (Main for the business, Core for platform concerns, a theme module), the numbered folder tree (people first, then things, Core's fixed 900s), the naming rules and their write-time check, the test switch constant, and the conventions every later entity follows (holder objects, configuration in constants, documentation on the element, expected size and indexes, business keys). Use when new-mendix-project reaches step 3, when Josh says "set up the modules", "scaffold the model structure", or when a new role or main business object needs its folder number.
---

# Set up the model structure

> **Paths.** `${CLAUDE_PLUGIN_ROOT}` below is the **mendix-starter** plugin's folder (`plugins/mendix-starter` in the mendix-agentic repository, or `<cache>/<marketplace>/mendix-starter/<version>` when installed from Claude Code's plugin cache; the folder that holds this skill's `skills/` folder), even when this file is read as plain text rather than loaded as a skill. The suite's tools are run through the starter's `scripts/suite.mjs`, which is only there: never look for it in the mendix-agentic plugin.

Runs after the workspace (step 1) and the connection re-test (step 2). Writes to the app go
through the `studio-pro-authoring` rules: prove the app, find before create, schema every time,
error check after the last write to each document. Where a write doesn't save itself, the suite's
after-write note gives the save command: run it at once. Nothing is
committed during setup. Setup itself never commits: the first commit comes after setup, in the next
session, through the suite's `version-control` skill (or by Josh).

The naming and placement rules are data, in the mendix-agentic plugin's `rules/naming.json`. The write-time
hook, the reviewer and the suite's house style all read that file. Do not restate the rules anywhere else;
point at it.

## 1. Read your rows; ask nothing

Read the *Model structure* rows from `new-mendix-project/defaults.md` and the kickoff overrides:

- **User roles** (people who sign in), in the order they matter. Default `RoleA`, `RoleB`.
  Administrator is always there and lives in Core (900), not in Main.
- **Main business objects**, in order. Default `ObjectA`, `ObjectB`. Only the main ones; small
  supporting entities go in the folder of the object they belong to.
- **Theme module**. Default `<Short>_Theme`.

Placeholders go under "Rename later" in `work/setup.md`. Never reuse another app's roles or
objects (Titan Time's Consultant, Project, Timesheet and so on are examples of the pattern, not
defaults).

## 2. Modules

1. `list_modules`; compare with `.claude/mendix-project.json` to prove the app.
2. For each of `Main`, `Core` and the theme module that is missing, **one at a time, never two in
   one message**: `ped_create_module`, then, from the workspace root,
   `node "${CLAUDE_PLUGIN_ROOT}/scripts/suite.mjs" skills/open-studio-pro/scripts/revive.mjs`,
   as a background command (Bash with run_in_background), then wait for it to finish before the
   next module: a restart can take up to about 48 minutes with every wait at its limit, longer than any command
   timeout, and cutting it short can leave Studio Pro closed. Never start a second one while it runs.
   It prints `answering` at once when Studio Pro is fine. When Studio Pro has gone silent
   (11.12.6 did, twice, right after a new app's third module) it closes Studio Pro,
   answering Save if it asks to save, and opens the app again on the same port. It force-stops it only
   if it doesn't answer or has no window left; one that answers but stays open is left open and named. That takes
   2 to 4 minutes, and the session's connection picks it up by itself. Record a restart in
   `work/setup.md` and carry on with the next module. Exit 1 means it couldn't bring Studio Pro
   back (or wouldn't close it, because the app couldn't be reopened, it still answers but
   something holds it open, or another agent holds the input lock): park the step (`park.mjs`) with its output. Use it only here: anywhere else,
   a silent Studio Pro is reported to Josh, not restarted.
3. **The new-app leftovers are Sitting A1** (`new-mendix-project/reference/manual-steps.md`):
   the connection has no delete. Josh points the Responsive home page at `Core.Entry` if it
   exists, otherwise at any existing page, then deletes `MyFirstModule` (Studio Pro also drops
   `MyFirstModule.User` from every user role) and the re-test module `ZZ_ConnTest`. Nothing here
   waits for it; the theme step points the home page at `Core.Entry` over the connection.
4. Marketplace modules are never edited. A change inside one goes through the patch register
   (`scaffold-core-module`).

## 3. Folder tree

The tree and its numbers: `reference/folders.md`. In short: Main 100–400 one folder per role,
500–800 one per business object; Core 900 Administrator, 901 Account, 903 Password,
905 Navigation, 993 Change Log, 994 Migrations, 995 Unit Tests, 996 Test Utilities, 997 Scheduled Events,
998 Configuration. Folder names are `<number>. <Name>`; inside each, `Flows`, `Pages`, `Popups`.

**Empty folders are not created.** The connection creates a folder only as a side effect of
`folderPath` when a document is created, and there is no folder tool and no delete. So:

- Write `docs/model-structure.md` in the workspace from `templates/model-structure.md`: the
  modules, each role's and object's folder number, and Core's fixed folders. That file is the
  record of the tree; Studio Pro shows a folder from its first document onwards.
- Every document is created with its full `folderPath` (for example
  `500. ObjectA/Pages`). Never create at the module root.
- Never create a placeholder document to make a folder appear.
- Creating a `Projects$Folder` as a document is untested; never try it in a setup run
  (unverified on 11.15). A `folderPath` with the dot and space was accepted on create for
  flows and constants (Ameristar Orion X, 11.15.0). Pages there landed at the module root and
  Josh moved them; whether a page create honours `folderPath` is unverified on 11.15, so read
  the page's folder back and park a misplaced page as a Sitting B6 move.

The setup steps fill Core's folders as they go: this step 998, `scaffold-security` 900, 901 and
903, `scaffold-core-module` 993, 994, 996 and 997, `scaffold-verification` 995.

## 4. The test switch

Create `Core.CONST_IsTestEnv` (Boolean, default `False`, not exposed to the client) in
`998. Configuration`, with documentation saying what it unlocks (Core 996 test utilities and
test accounts) and that it is switched on only in local and test environments, never in
production. Details in `reference/conventions.md` → Configuration.

## 5. Naming rules are live

The reviewer checks every rule in the suite's `rules/naming.json` (flow and enumeration
prefixes, constants, boolean attributes, page suffixes, `shared_` containers, unit-test names and
placement) against what a change adds or renames. There is no write-time naming check (removed in
mendix-agentic 2.4.0), so a bad name is caught at review, not when it is written.

## 6. Conventions every later change follows

Written here once; the plan and the reviewer apply them. Full text in
`reference/conventions.md`:

- Explicit logic: no attribute defaults, no entity validation rules, no event handlers, no
  calculated attributes. The one exception is a business key's unique and required rules.
- Data changes go through ACT_ flows, never default Save or Delete buttons.
- Each list screen gets a non-persistent `<Object>Selection` holder (filters, sort, paging);
  each dashboard a `<Role>Helper`. The data source flow reads it.
- Every tunable value is a `CONST_` in Core 998. Credential constants ship blank.
- Explanations live in each element's Documentation property, not in separate files.
- Every stored entity's documentation states its expected size; past about 10,000 rows it gets
  indexes on what its data sources filter and sort by.
- A business key only on entities whose rows leave the app.
- Pages use only their own module's data, except Core's account and configuration entities.

## 7. Josh's Studio Pro steps

Sitting A1 only (deleting `MyFirstModule` and `ZZ_ConnTest`), checked by check 7 once Sitting A
is detected. Until then check 7 is "parked: Sitting A1" in `work/setup.md` and the run carries
on. Creating the empty folders by hand is optional and never asked for.

## Checks (report each as passed / failed / not run)

1. **Modules.** `list_modules` shows `Main`, `Core` and the theme module, all `writable: true`.
2. **Test switch.** `ped_find_document` (Core, `Constants$Constant`) finds
   `Core.CONST_IsTestEnv` in folder `998. Configuration`; a read shows type Boolean, default
   `False`, `exposedToClient` false, documentation set.
3. **Error check.** `ped_check_errors` on `Core.CONST_IsTestEnv` returns `No errors found.` The
   call depends on what the connection takes (its tools, and the tool's own input schema): where it takes `filters`,
   `filters.documentNamePrefix: "Core.CONST_IsTestEnv"`; where it takes
   `documents`, `documents: [{documentType: "Constants$Constant", documentName:
   "Core.CONST_IsTestEnv"}]`. Where it has `lisp_run_script`
   instead, `(check-errors :type Constants$Constant :document Core.CONST_IsTestEnv)`, which answers `No problems found` for a
   wrong name too, so read the constant in the same script.
4. **Structure record.** `docs/model-structure.md` exists and has no `{{` placeholders left.
5. **Naming rules set.** `.claude/mendix-project.json` has `"naming": { "rules": "starter" }`,
   so the reviewer applies the starter naming rules.
6. **Nothing at a module root.** `ped_list_folder` on Main and Core lists no documents other
   than the singletons (domain model, module settings, module security).
7. **Leftovers gone (Sitting A1).** `list_modules` shows no `MyFirstModule` and no
   `ZZ_ConnTest`; the whole-app error check is clean (the form for this connection, one being
   `mx-check.mjs`, `mx check` on the saved model: `new-mendix-project/reference/manual-steps.md` →
   *The whole-app error check*). Parked until Sitting A is done.

Record each result in `work/setup.md` and carry on.
