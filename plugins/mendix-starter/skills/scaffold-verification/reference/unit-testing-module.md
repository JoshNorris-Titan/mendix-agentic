# The Unit Testing module: install and safe settings

Read this when installing the Unit Testing Marketplace module, checking its settings after a
module update, or when the remote API or test discovery misbehaves. Mendix's page:
https://docs.mendix.com/appstore/modules/unit-testing/ (read 2026-10-22).

## What the module gives

- Test discovery by name: microflows whose name starts `UT_` or `TEST_` (case-insensitive) in
  any module; the module is the suite, folders are cosmetic. Tests run alphabetically.
  `Setup` and `TearDown` (exact names) run once per module around its tests.
- Auto-rollback of everything a test commits.
- `UnitTesting.AssertUsingExpression` and Report Step actions.
- A remote API, `/unittests/`, on the running app:

| Call | Body | Answer |
|---|---|---|
| `POST /unittests/start` | `{"password": "<password>"}` | `204 No Content` |
| `POST /unittests/status` | same | `{"failures", "tests", "runtime" (-1 while running), "failed_tests": [{"name","error","step"}], "completed"}` |

  The API stays off when the password is empty, even with `RemoteApiEnabled` true.
- Its own data: `UnitTesting.UnitTest` rows (one per discovered test: `Name`, `Result`
  (`_1_Running`, `_2_Failed`, `_3_Success`), `LastRun`; `ResultMessage` and `LastStep` unverified
  on the installed version) and `UnitTesting.TestSuite` rows per module.
- Dependencies (from Mendix's page): Atlas Core, Atlas Web Content, Data Widgets, Accordion; the
  Java libraries come through managed dependencies. Its own pages use Atlas; that is the module's
  business, and the starter never copies them.

**The status call's `tests` count is not proof of discovery.** In Titan Time it stayed stale for
the life of a runtime (52 reported while 53 ran) `(seen on 11.12.2; re-check)`. `failed_tests` is
reliable. Which tests ran comes from the module's own rows through the test-proof endpoint
(`test-proof-endpoint.md`).

## Installing it

Go by the connection's own tools, not the version. Where `install_marketplace_module` is one of them, call it directly: read its
schema first. Where it isn't and the connection has `execute_handler`, it is a handler behind that. Read its details first
(`query_handlers` with `{"operation":"getDetails","names":["install_marketplace_module"]}`); on
11.15.0 they are:

- `install_marketplace_module` — "Installs a Mendix Marketplace module into the currently open
  Studio Pro project. The user must be signed in to Mendix Platform." Payload `versionId`
  (required, the Marketplace version UUID), `moduleName` (display name, used to match an existing
  module), `conflictResolution` (`auto` default: replace if it exists, add otherwise; `add`;
  `replace`).
- The version id comes from the Marketplace search handler
  `mcp_mendix-marketplace_Component_GetComponentIDsByCriteria` (payload `SearchCriteria`), also
  behind `execute_handler`.

Steps (run on Ameristar Orion X, 11.15.0: Marketplace component 390, version published
2026-09-16; the install call timed out and had landed, so re-read before retrying):

1. `list_modules`. If `UnitTesting` is there, skip to *Settings* and record its version.
2. `execute_handler` → `mcp_mendix-marketplace_Component_GetComponentIDsByCriteria` with
   `{"SearchCriteria": "Unit Testing"}`. Pick the Mendix-published "Unit Testing" module and the
   newest version whose minimum Studio Pro version is at or below the app's. Install it without
   asking (the defaults say so); record the module, version and release date in
   `work/setup.md`.
3. `execute_handler` → `install_marketplace_module` with `{"versionId": "<uuid>", "moduleName":
   "Unit Testing", "conflictResolution": "add"}`. `add` never replaces anything already there.
4. `list_modules` again: `UnitTesting` present, `fromMarketplace: true`, not writable.
5. Install any dependency the error check then reports missing (Accordion is the usual one) the
   same way.
6. The whole-app error check: the form for this connection, the new module included
   (`ped_check_errors` with no filter, `(check-errors)`, or `mx-check.mjs` on the saved model:
   `new-mendix-project/reference/manual-steps.md` → *The whole-app error check*). Widgets flagged as out of date are Sitting B4 (Update all widgets). A Marketplace module that does not compile on this Studio Pro version is parked as a
   Sitting B6 row with the error; never patch it.

If the handler refuses or Studio Pro is not signed in, park it as a Sitting B6 row (Marketplace
tab in Studio Pro, "Unit Testing", Download, add as a new module) and carry on with everything
that does not need the module; continue at step 4 once `list_modules` shows it.

A module install is a model change like any other: it saves itself and is committed with the rest of the setup.

## Settings

| What | Where | Value | Why |
|---|---|---|---|
| Start-up | `Core.ASU_Core_OnStartup` calls the module's start-up microflow (find it in `UnitTesting` with `ped_list_folder`; Mendix calls it "Startup") | Custom error handler, Critical on `Core.Startup`, continue | Registers the remote API. Never set it as the app's after-startup flow; the starter's own flow calls it. |
| `UnitTesting.Enabled` | local configuration override | `True` | Default off outside local development; stays off in every Cloud environment (register). |
| `UnitTesting.FindJUnitTests` | local configuration override (and the register says False everywhere) | `False` | Default `True`; when on, a `NoClassDefFoundError` in its Java broke discovery and the suite found nothing `(seen on 11.12.2; re-check)`. A run that reports zero tests is this, not success. |
| `UnitTesting.RemoteApiEnabled` | local configuration override | `True` | Off everywhere else. |
| `UnitTesting.RemoteApiPassword` | local configuration, **private value** | generated | Never a shared value in the model; never set in a Cloud environment. |
| `runtimePortOnlyLocal` | local configuration | `true` | The local app listens only on this machine. |
| Module role `UnitTesting.TestRunner` | not granted in setup | none | Only needed for the module's own overview page; Claude does not need it. Granting it is a security change for a later plan. |

The module's own constants cannot be changed in the module (Marketplace modules are read-only
over the connection); only run-configuration overrides and Portal values.

Overrides are written as in `scaffold-core-module/reference/configuration.md` → *Local run
configuration overrides*.

### The password

1. `scaffold-workspace` generated it into `<workspace>/.claude/state/unittest-password`
   (gitignored, 32 characters). If the file is missing, generate it the same way, never echoing
   it into the conversation.
2. Add the override as `Settings$PrivateValue` (the override first, the private value in its own
   operation). Josh pastes the value in **Sitting B1**: App Settings → Configurations → Default →
   Constants → `UnitTesting.RemoteApiPassword`, from that file (Claude opens it in VS Code for
   him). After the paste, `git -C <checkout> status --short` and search the changed files for
   the password's first characters. On Ameristar Orion X (11.15.0) it appeared in no file of the
   checkout.
3. If a private value cannot be written, park it as a Sitting B6 row. A shared value is never
   the fallback in an unattended run (it would land in the model and in git).

`run-unit-tests.mjs` reads the password from `MX_UNITTEST_PASSWORD` or that file. It is never
printed.

## After a module update

Re-check every row of the settings table, re-run the first tests, and confirm the test-proof
endpoint reports no `missingMembers`.
