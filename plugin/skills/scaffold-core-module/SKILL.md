---
name: scaffold-core-module
description: Set up the Core module's runtime patterns in a new mendix-starter app — the scheduled-event time zone, configuration constants (Core 998), the after-startup flows, self-running data migrations, guarded scheduled jobs, the status-change log with its pruning job, test utilities (Core 996), the error-handling and logging convention, and the workspace docs that track them (environment register, migrations register, Marketplace patch register, log nodes). Step 5 of new-mendix-project; also use when Josh says "set up Core", "scaffold the core module", or when an existing starter app is missing one of these pieces.
---

# Set up the Core module's runtime patterns

Runs after `scaffold-model-structure` (Core and Main exist with their numbered folders) and
`scaffold-security` (module roles exist). Email is not here; it is the `add-email` add-on.

Read `mendix-starter:studio-pro-authoring` (front page) first. Every write below follows it:
find before create, `ped_get_schema` for every type, one `ped_check_errors` per document after
its last write. Each section names the reference file that holds the exact design; open only
the one for the step in hand.

## 0. Ask Josh, in one message

- **Business time zone** (IANA, default `America/Chicago`).
- **Change-log retention** in days (default 730).
- **Production URL**, if known (default: blank until the first production environment exists).
- **Seed scenarios**: one per role from `scaffold-security`, named for what a tester needs
  (default: `OneAccountPerRole` only).

## 1. App Settings: time zones and after-startup

Set `scheduledEventTimeZoneCode` and `defaultTimeZoneCode` on the Runtime part to the business
zone, and `afterStartupMicroflow` to `Main.ASU_App_OnStartup` (created in step 3). Mechanics and
the read-back: `studio-pro-authoring/reference/app-settings.md`. Settings writes are unverified on
11.15; if refused, give Josh the exact App Settings change and carry on.
Detail: `reference/scheduled-jobs.md` → *Time zone*.

## 2. Constants in Core → 998 Configuration

Create the starter constants and set the local run configuration's overrides. Secrets ship blank,
are never exposed to the client, and are set and masked in the Portal.
Detail: `reference/configuration.md`.

## 3. Start-up flows and the Java helper

`Core.JA_GetApplicationRootUrl` and `Core.JA_GetObjectKey` (definitions over the connection,
unverified on 11.15; Java pasted from `templates/java/` into the generated files on disk after
the first run, per `studio-pro-authoring/reference/java-actions.md`), `Core.ASU_Core_OnStartup`, and
the app's entry `Main.ASU_App_OnStartup`, which calls Core's start-up and then Main's migrations.
Core never calls Main. Detail: `reference/migrations.md` → *Start-up*.

## 4. Self-running migrations (Core → 993 Migrations)

`Core.AppliedMigration`, `SUB_Migration_HasRun`, `SUB_Migration_MarkApplied`, the task queue
`Core.BatchQueue`, and `docs/migrations.md` from the template. No migration ships with the
starter; the reference gives the shape every future one follows (idempotent, marker last,
Critical on failure, app still boots, large backfills queued in batches, destructive ones
marked). Detail: `reference/migrations.md`.

## 5. Status-change log (Core → 994 Change Log)

`Core.ChangeLog` (no associations to Main; one composite index; read-only for every role),
`SUB_ChangeLog_Write`, and the pruning job past `CONST_ChangeLogRetentionDays`.
Detail: `reference/change-log.md`.

## 6. Guarded scheduled jobs (Core → 997 Scheduled Events)

The `_Guarded` wrapper pattern, applied first to the change-log prune. The scheduled event itself
is a manual step (the connection cannot reach scheduled events). Detail:
`reference/scheduled-jobs.md`.

## 7. Test utilities (Core → 996 Test Utilities)

`SUB_TestData_IsAllowed` (the switch, the production URL and the admin role, all three), one
`ACT_TestData_Seed_<Scenario>` per scenario Josh named, `ACT_TestData_Reset`. The admin page
waits until `scaffold-theme` has made the layouts. Detail: `reference/test-utilities.md`.

## 8. Workspace docs

Copy into the workspace `docs/` and fill: `templates/environment-register.md`,
`templates/migrations.md`, `templates/marketplace-patches.md`, `templates/log-nodes.md`.
Fill the register's rows for every constant and scheduled event this step created. The logging
rules themselves are in `reference/error-handling-and-logging.md`; the log-nodes doc is the
project's fixed list.

## Manual Studio Pro steps for Josh

Collect these and hand them over in one message at the end, each with exact values:

1. **Scheduled event** `ChangeLog_Prune`: Core → 997 Scheduled Events, microflow
   `Core.SCE_ChangeLog_Prune_Guarded`, daily at 04:00, time zone `Server`; enabled in the local
   configuration only (each Cloud environment is set in the Portal per the register).
2. **App Settings**, only if step 1's writes were refused.
3. **Test utilities page** `Core.TestUtilities_Overview`, after `scaffold-theme` (Claude can
   create it then; the layout must exist first). Until then the seed flows run from the
   connection or a unit test, not a page.
4. **Run the app once** (or allow Claude to via `mendix_app`) so the Java compiles and the
   start-up flow runs.

## Checks

Report each as **passed**, **failed** or **not run**, with the call and what it returned:

1. `ped_check_errors` with `documentNamePrefix: "Core"` → `No errors found.`
2. App Settings read back: scheduled-event and default time zones equal the business zone;
   after-startup is `Main.ASU_App_OnStartup`.
3. `Core.ChangeLog` read back: no association to a Main entity, one index of three attributes,
   no access rule grants write, create or delete.
4. `Core.AppliedMigration` read back: no access rules.
5. Constants read back: `CONST_IsTestEnv` default `False`; every secret constant blank and not
   exposed to the client; the local configuration overrides listed in `reference/configuration.md`.
6. The app starts (after the run in manual step 4): `/app-logs/app.log` shows the
   `Core.Startup` Info line and no Critical line. **Not run** until the app has run.
7. Every constant and scheduled event created here has a row in `docs/environment-register.md`.

Then tell Josh the next step (`scaffold-theme`) and list the manual steps still open.
