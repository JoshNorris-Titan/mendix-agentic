# Start-up and self-running data migrations

Read this when setting up the start-up flows, adding a migration (a backfill for a new attribute,
a data fix, a data move), or when a migration failed in an environment. Pattern taken from Titan
Time's `docs/reference/DATA-MIGRATIONS.md`, with batching added.

A schema change often needs a matching data change in every database: local, test, acceptance,
production. An admin button and a note ("remember to click this") fails because nobody
remembers and nothing records it. A migration runs itself at start-up, once per database, and
leaves a dated row saying it did.

## Start-up

| Document | Folder | What it does |
|---|---|---|
| `Main.ASU_App_OnStartup` | Main root (or the folder the project's own rules name for start-up) | The app's after-startup flow (App Settings). Calls `Core.ASU_Core_OnStartup`, then each Main migration wrapper in order. Returns `true`. |
| `Core.ASU_Core_OnStartup` | `998. Configuration` | Core's own start-up: Core migrations, then whatever later steps add (the Unit Testing start-up and the test-proof handler, added by `scaffold-verification`). Logs one Info line on `Core.Startup`. Returns `true`. |
| `Core.JA_GetApplicationRootUrl` | `998. Configuration` | Java action, no parameters, returns the runtime's application root URL as a String. Used by the test-data guard. Josh creates the definition (Sitting A4; the connection refuses Java action create and update on 11.15.0); after the first build Claude pastes the user code from `../templates/java/JA_GetApplicationRootUrl.java`. |

Core never calls Main; Main's start-up calls Core's. Every call in either start-up flow has
`errorHandlingType: Custom`, and its error path logs at **Critical** (with
`includeLatestStackTrace: true`) on the node of what failed, then **continues to the next call**
(merge back into the main line), never to an error end event. Both flows return `true` on every
path: an after-startup flow that fails or returns `false` stops the app from starting
(Mendix behaviour; unverified on 11.15).

The after-startup flow has a platform time limit (about 15 minutes on Mendix Cloud). Anything
that could take longer is queued, not run inline (see *Large backfills*).

## The three pieces

| Element | What it does |
|---|---|
| `Core.AppliedMigration` | Persistable, one row per migration applied to **this** database: `MigrationName` (String, 200), `AppliedOn` (DateTime, localize off). No associations, no access rules (system-only). |
| `Core.SUB_Migration_HasRun` | Parameter `MigrationName` (String); retrieves `AppliedMigration[MigrationName = $MigrationName]` (first); returns `$Found != empty`. |
| `Core.SUB_Migration_MarkApplied` | Parameter `MigrationName`; if `SUB_Migration_HasRun` is false, creates and commits a row with `AppliedOn = [%CurrentDateTime%]`. Calling it twice leaves one row. |

"No row" means "not applied", so a fresh database needs no seeding. A row per migration rather
than a Boolean flag answers "did acceptance get this, and when?".

Plus `Core.BatchQueue` (`Queues$Queue`, `parallelismExpression: "1"`, `clusterWide: true`) in
`994. Migrations`, used by every batched migration and bulk job so batches never run in
parallel with each other. `Core.BatchQueue` was created over the connection on Ameristar
Orion X (11.15.0); if a create is refused, park it as a Sitting B6 row.

## Adding a migration

Names use one stable string, `<Module>_<Thing>_<Change>` (for example
`Order_Status_BackfillFromLegacy`). Put the string in a local variable once and pass the
variable to both calls; a typo between guard and marker makes the migration run on every boot.

1. **The work**, `SUB_Migrate_<Thing>_Run`, in the owning module (Main data → Main). Safe to run
   twice: it selects only rows that still need the change, so a retry finds nothing to redo.
   Bulk rules from `studio-pro-authoring/reference/validation-and-patterns.md` apply: no commit
   or retrieve inside a loop, one list commit.
2. **The wrapper**, `SUB_Migrate_<Thing>_IfNeeded`:
   - `SUB_Migration_HasRun`; if true, log **Debug** on `<Module>.Migration` and end;
   - otherwise run the work, then `SUB_Migration_MarkApplied` **last**, then log **Info** with a
     count of what it touched.
3. **Call the wrapper** from the start-up flow of its module (`Main.ASU_App_OnStartup` for Main),
   after the existing calls, `errorHandlingType: Custom`, error path → Critical on
   `<Module>.Migration` naming the migration and saying the app started without it → continue.
4. **Register it** in the workspace's `docs/migrations.md`: name, what it does, destructive or
   not, how big, where it was added.
5. **Test the pair**, not the real migration: see *Tests*.

### Why the marker goes last

The marker sits in the same transaction as the work. If the work throws, the rollback takes the
marker with it, and the next start retries. A marker written first would record a failed
migration as done. Whether a Custom-with-rollback handler on one wrapper call also rolls back
earlier wrappers' work in the same start-up is unverified on 11.15; either way is safe, because
an earlier migration that is rolled back loses its own marker too and re-runs next start.

### Why the app still boots

A failed migration logs Critical and start-up carries on. A production that will not start is a
bigger problem than an un-migrated value. The cost is that an environment can run un-migrated
if nobody reads the log, so the line is Critical: Mendix Cloud alerts fire on Critical, and the
`check-logs` skill reports it as a Problem.

## Large backfills: queued, batched

Anything that touches more than a few thousand rows, or could approach the start-up time limit,
is queued from start-up rather than run inside it.

- The wrapper checks `HasRun`; if not run, it **queues** `SUB_Migrate_<Thing>_Batch_Guarded`
  on `Core.BatchQueue` (Call Microflow with `queueSettings`) and ends. Start-up does not wait.
- `SUB_Migrate_<Thing>_Batch_Guarded` calls `SUB_Migrate_<Thing>_Batch` with a Custom handler;
  its error path logs Critical on `<Module>.Migration` and ends with an error event. Same
  wrapper shape as scheduled jobs (`scheduled-jobs.md`).
- `SUB_Migrate_<Thing>_Batch` retrieves **one batch**: a `Microflows$CustomRange` with
  `limitExpression: "@Core.CONST_BatchSize"` and **no offset**, constrained to rows that still
  need the change (so processed rows drop out). It changes them in memory, commits the list
  once, logs Info with the count, and:
  - if the batch was full, queues itself (the guarded version) again;
  - if not, calls `SUB_Migration_MarkApplied` (the marker is written in the last batch's
    transaction).
- Each queued run is its own transaction, so a failure loses one batch, not all of them.
- If no XPath can tell processed rows from unprocessed ones, add a temporary marker attribute,
  or page with an offset over a stable sort on a value the migration does not change. Say which
  in the migration's register row.
- A restart before the chain finishes queues a second chain. That is safe: both pick only rows
  still needing the change, the queue runs one task at a time, and `MarkApplied` never writes
  a second row.

Some versions' connections can't set the batch's range (first found on 11.12.2, SPB-134): the retrieve comes with an
"all objects" range the connection won't replace or clear, and a range put in the retrieve's
constructor is dropped. `mf-build.mjs` knows which (`retrieveRange` in the suite's `lib/studio-pro-versions.mjs`) and refuses
a range there: build the retrieve without it and set the range in Studio Pro. Everywhere else give
`mf-build.mjs` the range.

## Destructive migrations

A migration that deletes rows, or overwrites values that cannot be recomputed, is
**destructive**:

- its wrapper's Documentation starts `DESTRUCTIVE:` and says what is lost;
- its row in `docs/migrations.md` has Destructive = **yes**;
- the release that first carries it takes an on-demand production backup before deploying
  (the release runbook treats a migration whose documentation says it deletes or rewrites
  data as destructive and puts a backup step before the deploy).

Safe to re-run is not the same as reversible.

## Tests (Core → 995 Unit Tests/Migrations)

Written by `scaffold-verification`:

- `UT_SUB_Migration_HasRun_FalseForUnknownName`
- `UT_SUB_Migration_HasRun_TrueForAppliedRow`
- `UT_SUB_Migration_MarkApplied_WritesOneRowOnRepeat`

They use synthetic `ut-migration-*` names, so they could never mark a real migration applied even
if rollback failed. A real migration's run-once behaviour is not unit-tested (that would mean
writing its real name into a test row); prove it with two starts: the first logs Info and writes
one row, the second logs Debug and still shows one row.
