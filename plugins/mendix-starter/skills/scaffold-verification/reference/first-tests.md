# The first tests (Core → 995 Unit Tests)

Read this when writing the starter's first tests, or as the worked example for any new test.
Rules (shape, naming, no blind tests, test data): `studio-pro-authoring/reference/unit-tests.md`
and Studio Pro's `microflow-unit-testing` skill. Starter shape: name `UT_<FlowName>_<Behaviour>`,
no parameters, returns nothing, one behaviour per test, a Report Step before every assertion,
nothing asserted inside an error handler, its own data, never an account committed.

## The harness pair (folder root)

Proves the module really rolls back what a test commits. Without it every other test's
"creates its own data" is an assumption.

| Test | Does | Asserts |
|---|---|---|
| `UT_Harness_RollbackA` | Commits a `Core.AppliedMigration` named `ut-harness-rollback` | The row exists after the commit (so B's check means something) |
| `UT_Harness_RollbackB` | Retrieves `AppliedMigration[MigrationName = 'ut-harness-rollback']` | It is empty |

Tests run alphabetically, so A always runs before B. If B fails, every test's data is leaking:
record the run as failed in `work/setup.md` with the reason, and never "fix" B.

## Migrations (`995. Unit Tests/Migrations`)

| Test | Arrange / Act | Assert | Would go red if… |
|---|---|---|---|
| `UT_SUB_Migration_HasRun_FalseForUnknownName` | Call `HasRun('ut-migration-unknown')` | returns `false` | `HasRun` ignored its parameter or always returned true |
| `UT_SUB_Migration_HasRun_TrueForAppliedRow` | Create and commit a `Core.AppliedMigration` row directly (`MigrationName` `'ut-migration-applied'`, `AppliedOn` `[%CurrentDateTime%]`), then `HasRun('ut-migration-applied')` | returns `true` | `HasRun`'s answer was inverted, or it looked for the name in the wrong attribute or entity |
| `UT_SUB_Migration_MarkApplied_WritesOneRowOnRepeat` | `MarkApplied('ut-migration-repeat')` twice; retrieve rows with that name | exactly one row; its `AppliedOn` is not empty | `MarkApplied` stopped checking `HasRun` or stopped stamping |

Synthetic `ut-migration-*` names can never match a real migration.

Arrange a flow's input directly, never through another flow that calls the flow under test.
`MarkApplied` calls `HasRun` itself, so a test that sets up with `MarkApplied` can't go red when
`HasRun` is inverted: the inverted check skips the row and then still answers true (shown on
SPB Starter). That pairing (the marker writes what the guard reads) is covered by
`WritesOneRowOnRepeat`, which retrieves the rows by name itself.

## Change log (`995. Unit Tests/Change Log`)

| Test | Arrange / Act | Assert | Would go red if… |
|---|---|---|---|
| `UT_SUB_ChangeLog_Write_StoresOldAndNewStatus` | Call `SUB_ChangeLog_Write('UT.Entity', 'ut-changelog-1', 'Draft', 'Submitted')`; retrieve by `RecordKey` | one row; each of `EntityName`, `OldStatus`, `NewStatus` equals what was passed; `ChangedOn` not empty | the flow swapped or dropped a value |
| `UT_SUB_ChangeLog_PruneBatch_DeletesOnlyOlderRows` | Create and commit two rows dated 1900-01-01 and 1900-01-03 (`RecordKey` `ut-prune-old` / `ut-prune-new`); call `SUB_ChangeLog_PruneBatch` with cutoff 1900-01-02 | the old row is gone, the new row remains | the comparison flipped (`<` vs `>`) or the cutoff was ignored |

The prune test's cutoff is a test value, never the retention constant; no real row is that old,
so the batch is never full and never queues itself.

## Test utilities guard (`995. Unit Tests/Test Utilities`)

All call `Core.SUB_TestData_IsAllowedFor` with values, never the constants:

| Test | Values (IsTestEnv, RootUrl, ProductionUrl) | Expect |
|---|---|---|
| `UT_SUB_TestData_IsAllowedFor_RefusesWhenSwitchOff` | `false`, `'http://localhost:8080/'`, `''` | `false` |
| `UT_SUB_TestData_IsAllowedFor_RefusesProductionUrl` | `true`, `'https://APP.example.com/'`, `'https://app.example.com'` | `false` (case-insensitive) |
| `UT_SUB_TestData_IsAllowedFor_RefusesRemoteWhenNoProductionUrl` | `true`, `'https://test.example.com/'`, `''` | `false` |
| `UT_SUB_TestData_IsAllowedFor_AllowsLocalhost` | `true`, `'http://localhost:8080/'`, `''` | `true` |

The last one is the test that proves the other three are not passing because the flow always
says no.

## Java actions (`995. Unit Tests/Java Actions`)

These two are what proves the actions in setup, where no other flow has called them yet
(`../../scaffold-core-module/reference/java-helpers.md`). Each calls its action directly, with no error handler, so an error in
the Java fails the test. Write each as soon as its action's definition exists.

| Test | Arrange / Act | Assert | Would go red if… |
|---|---|---|---|
| `UT_JA_GetApplicationRootUrl_ReturnsWebAddress` | Call `Core.JA_GetApplicationRootUrl` | the result starts with `'http'` | the code was still the stub, or returned an empty text |
| `UT_JA_GetObjectKey_ReturnsOwnKeyPerObject` | Create two `Core.AppliedMigration` objects, not committed; call `Core.JA_GetObjectKey` with each | both keys are not empty, and they differ | the code was still the stub, or ignored `Record` |

`Core.JA_TestProof_Register` needs no test: `run-unit-tests.mjs` can print its `TESTS` line only when the endpoint it registers answers.

## Writing them

For each: `ped_find_document` first; `ped_get_schema` for every activity type in one call;
create; format with `mendix-microflow-format`; `ped_check_errors` on the document; re-read and
confirm the three no-blind-test conditions. Then run them all with `run-unit-tests.mjs` and
report each as passed with the output line, or **written but unproven**.

A test counts as **shown red** only when it was actually seen failing against a broken version
of its flow. The tables' last column says how it could go red; that is the reasoning, not the
proof. Unless a flow was really broken and the run seen failing, report each first test as
"passed, red unproven".
