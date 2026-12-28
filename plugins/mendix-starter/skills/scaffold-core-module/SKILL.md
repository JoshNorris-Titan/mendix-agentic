---
name: scaffold-core-module
description: Set up the Core module's runtime patterns in a new mendix-starter app — the scheduled-event time zone, configuration constants (Core 998), the after-startup flows, self-running data migrations, guarded scheduled jobs, the status-change log with its pruning job, test utilities (Core 996), the error-handling and logging convention, and the workspace docs that track them (environment register, migrations register, Marketplace patch register, log nodes). Step 5 of new-mendix-project; also use when Josh says "set up Core", "scaffold the core module", or when an existing starter app is missing one of these pieces.
---

# Set up the Core module's runtime patterns

Runs after `scaffold-model-structure` (Core and Main exist with their numbered folders) and
`scaffold-security` (module roles exist). Email is not here; it is the `add-email` add-on.

Read `mendix-agentic:studio-pro-authoring` (front page) first. Every write below follows it:
find before create, `ped_get_schema` for every type, one `ped_check_errors` per document after
its last write. Each section names the reference file that holds the exact design; open only
the one for the step in hand.

## 0. Read your rows; ask nothing

Read the *Core module* rows from `new-mendix-project/defaults.md` and the kickoff overrides:
business time zone (`America/Chicago`), change-log retention (730 days), production URL (blank),
seed scenarios (`OneAccountPerRole`). The test-account password is already in
`.claude/state/test-account-password` (`scaffold-workspace`; generate it the same way if the
file is missing). Never echo it.

## 1. App Settings: time zones and after-startup

Set `scheduledEventTimeZoneCode` and `defaultTimeZoneCode` on the Runtime part to the business
zone. (`afterStartupMicroflow` is set at the end of step 3, once its flow exists.) Mechanics and
the read-back: `studio-pro-authoring/reference/app-settings.md`. These writes landed on Ameristar
Orion X (11.15.0); a refused one is parked as a Sitting B6 row.
Detail: `reference/scheduled-jobs.md` → *Time zone*.

## 2. Constants in Core → 998 Configuration

Create the starter constants and set the local run configuration's overrides. Secrets ship blank,
are never exposed to the client, and are set and masked in the Portal.
`CONST_TestAccountPassword` gets a private-value override; Josh pastes the generated value in
Sitting B1. Detail: `reference/configuration.md`.

## 3. Start-up flows and the Java helpers

`Core.ASU_Core_OnStartup` and the app's entry `Main.ASU_App_OnStartup`, which calls Core's
start-up and then Main's migrations. Core never calls Main. Then set App Settings →
`afterStartupMicroflow` to `Main.ASU_App_OnStartup`. Detail: `reference/migrations.md` →
*Start-up*.

The two Java actions, `Core.JA_GetApplicationRootUrl` and `Core.JA_GetObjectKey`: who makes them goes by the connection's
tools (`reference/java-helpers.md`).

- **It has `compile_java`:** Claude made and compiled them in phase 3b of `new-mendix-project`; if they aren't there (this skill
  run by itself), make them now, by that page. Wire the calls now (the test-data guard, `SUB_<Entity>_SetStatus` flows).
- **It doesn't, or a create was refused:** they are Josh's (Sitting A4 and A5). Build everything that does not call them now. Once both are detected
  (`ped_read_document`) and the app has been built once (the suite's `studio-pro-authoring/scripts/app-run.mjs`),
  paste the user code from `templates/java/` between `BEGIN USER CODE` / `END USER CODE` in the
  generated files, then wire the calls.
  Until then the calling flows are "parked: Sitting A4/A5" in `work/setup.md`
  (`studio-pro-authoring/reference/java-actions.md`).

## 4. Self-running migrations (Core → 994 Migrations)

`Core.AppliedMigration`, `SUB_Migration_HasRun`, `SUB_Migration_MarkApplied`, the task queue
`Core.BatchQueue`, and `docs/migrations.md` from the template. No migration ships with the
starter; the reference gives the shape every future one follows (idempotent, marker last,
Critical on failure, app still boots, large backfills queued in batches, destructive ones
marked). Detail: `reference/migrations.md`.

## 5. Status-change log (Core → 993 Change Log)

`Core.ChangeLog` (no associations to Main; one composite index; read-only for every role),
`SUB_ChangeLog_Write`, and the pruning job past `CONST_ChangeLogRetentionDays`.
Detail: `reference/change-log.md`.

## 6. Guarded scheduled jobs (Core → 997 Scheduled Events)

The `_Guarded` wrapper pattern, applied first to the change-log prune. Claude creates the scheduled
event `Core.ChangeLog_Prune` itself with the suite's `jobs.mjs` (the connection has no tool for
scheduled events; `jobs.mjs` writes through Studio Pro's model service): `event-new` on
`Core.SCE_ChangeLog_Prune_Guarded`, daily 04:00 on the app's scheduled-event time zone (`Server`),
disabled, then `restructure.mjs` moves it into `997. Scheduled Events`. In a setup run both have what
they need from step 1 (the model service, and setup's write approval). The commands, what they need
and what to do when they are refused: `reference/scheduled-jobs.md` → *Creating the event*.

## 7. Test utilities (Core → 996 Test Utilities)

`SUB_TestData_IsAllowedFor` and `SUB_TestData_IsAllowed` (the switch, the production URL and
the admin role, all three), one `ACT_TestData_Seed_<Scenario>` per scenario in the defaults,
`ACT_TestData_Reset`. The guard's root-URL call waits for Sitting A4 where that action is Josh's; the admin page
`Core.TestUtilities_Overview` waits for the layouts (Sitting A9) and is built with step 6b.
Detail: `reference/test-utilities.md`.

## 8. Workspace docs

Copy into the workspace `docs/` and fill: `templates/migrations.md`,
`templates/marketplace-patches.md`, `templates/log-nodes.md`.

Add a row to `docs/environment-register.md` for every constant and scheduled event this step
created (`reference/configuration.md` → *Register rows*). The register's template and its
environment columns belong to `new-mendix-project` step 9 (`../new-mendix-project/reference/environments.md`, skipped by default); if the file
does not exist yet, create it from `../new-mendix-project/templates/environment-register.md`
with no environment columns, and that step adds them. The logging rules themselves are in
`reference/error-handling-and-logging.md`; the log-nodes doc is the project's fixed list.

## Josh's Studio Pro steps

From `new-mendix-project/reference/manual-steps.md`; Claude checks each itself. A4 and A5 are on it only where Claude couldn't make
them (step 3):

| Item | What | Checked by |
|---|---|---|
| A4 | Java action `Core.JA_GetApplicationRootUrl` | `ped_read_document`: folder `998. Configuration`, no parameters, returns String |
| A5 | Java action `Core.JA_GetObjectKey` | `ped_read_document`: folder `993. Change Log`, type parameter `RecordType`, parameter `Record`, returns String |
| B1 | Paste `Core.CONST_TestAccountPassword` from `.claude/state/test-account-password` | the seed flow signs in a test account |

The scheduled event is not on this list: Claude creates it (step 6). Claude runs the app itself (the
suite's `studio-pro-authoring/scripts/app-run.mjs`); nothing here waits for Josh to press F5.

## Checks

Report each as **passed**, **failed**, **parked** or **not run**, with the call and what it
returned:

1. Error check on the whole of Core → `No errors found.` The call depends on what the
   connection takes (its tools, and `ped_check_errors`'s own input schema): where it takes `filters`,
   `filters.documentNamePrefix: "Core"`; where it takes `documents` (no
   prefix filter), one `{documentType, documentName}` entry per document this skill wrote plus
   the Core domain model (`{documentType: "DomainModels$DomainModel", documentName: "Core"}`).
   With `documents` a name that doesn't exist answers `Could not find '<name>'`, which is a failure. Where it has
   `lisp_run_script` instead, the script `(check-errors)` with neither filter, which is the whole app: `No problems found`.
2. App Settings read back: scheduled-event and default time zones equal the business zone;
   after-startup is `Main.ASU_App_OnStartup`.
3. `Core.ChangeLog` read back: no association to a Main entity, one index of three attributes,
   no access rule grants write, create or delete.
4. `Core.AppliedMigration` read back: no access rules.
5. Constants read back: `CONST_IsTestEnv` default `False`; every secret constant blank and not
   exposed to the client; the local configuration overrides listed in `reference/configuration.md`.
6. The app starts with the Java code in: `app-run.mjs` reports the app answering, so the
   after-startup flow returned true. The `Core.Startup` Info line in `/app-logs/app.log` is
   confirmed if the log is readable (it was empty over the connection on Ameristar Orion X).
7. Every constant and scheduled event created here has a row in `docs/environment-register.md`.
8. `jobs.mjs show event Core.ChangeLog_Prune` reads back: microflow `Core.SCE_ChangeLog_Prune_Guarded`,
   a `DaySchedule` at 04:00, time zone `Server`, `enabled: false`, and `"folder": "Core/997. Scheduled Events"`
   (read from the `.mpr` on disk; a few seconds after the move). Parked if `jobs.mjs` was refused
   (`reference/scheduled-jobs.md`).

Record each result in `work/setup.md` and carry on.
