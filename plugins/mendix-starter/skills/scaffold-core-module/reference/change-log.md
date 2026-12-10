# The status-change log (Core → 993 Change Log)

Read this when setting up the log, when a flow changes a status (it must write a row), or when
history needs to be shown somewhere.

One general log any record type writes to: who moved which record, from what, to what, when.
Every flow that changes a status writes a row; the Gate 4 reviewer checks for it.

## The entity

`Core.ChangeLog`, persistable:

| Attribute | Type | Notes |
|---|---|---|
| `EntityName` | String (200) | Qualified entity name, written as a literal by the caller: `'Main.Order'`. |
| `RecordKey` | String (100) | The record's business key where it has one, otherwise its object id from `Core.JA_GetObjectKey`. |
| `OldStatus` | String (100) | `getKey($Old)` of the enumeration, or `''` on creation. |
| `NewStatus` | String (100) | `getKey($Order/Status)`. |
| `ChangedOn` | DateTime | Set by the flow to `[%CurrentDateTime%]`. No default. |

Association `Core.ChangeLog_User` → `System.User` (reference, owner ChangeLog). Deleting a user
keeps the log rows (delete behaviour on the user side: keep the ChangeLog objects; set it and read
it back). An empty user means the change was made by the system (a scheduled job, start-up).

- **No association to any Main entity.** Core never depends on Main; the log works for any
  record through `EntityName` + `RecordKey`.
- **One composite index**: `EntityName`, `RecordKey`, `ChangedOn` (descending), in that order. It
  serves "history of this record, newest first". The prune job's `ChangedOn <` filter does not
  use it; at night that scan is accepted. If the table grows past a few million rows, a second
  index on `ChangedOn` goes through a plan.
- **No access rules.** Read-only for every role in the strictest form: no role can read or write
  it directly; only flows write it. A project that shows history adds, in the change that adds
  the page, one read-only rule for the role that needs it (`defaultMemberAccessRights: "None"`,
  each member `ReadOnly`, no create, no delete, a row constraint where one means something). Never
  a writable rule.
- Never put tokens, passwords, email bodies or free text a user typed in it.

Over the connection: add the entity, then the attributes, then the association, then the index
(`DomainModels$Index` with `DomainModels$IndexedAttribute` items, attribute by qualified name).
Read the entity back after each step.

## Writing a row

`Core.SUB_ChangeLog_Write` (`993. Change Log`), parameters `EntityName`, `RecordKey`,
`OldStatus`, `NewStatus` (all String). It creates the row with `ChangeLog_User = $currentUser`
(empty when there is no user) and `ChangedOn = [%CurrentDateTime%]`, and commits it. Because it
runs inside the caller's transaction, a rolled-back status change rolls back its log row too.

`Core.JA_GetObjectKey` (Java action in `993. Change Log`: type parameter `RecordType`, one
parameter `Record` of that type, returns String) returns the object's id as text. Josh creates
the definition (Sitting A5; the connection refuses Java action create and update on 11.15.0);
after the first build Claude pastes the user code from `../templates/java/JA_GetObjectKey.java`.
Object ids are stable within one database and differ between environments; fine for history,
never for matching across environments. Every call to it gets the custom error handler
(`error-handling-and-logging.md`).

The calling pattern, in the flow that changes the status (usually a `SUB_<Entity>_SetStatus`):

1. Keep the old value: `$OldStatus = getKey($Order/Status)` **before** the change.
2. Change and commit the record.
3. Call `Core.SUB_ChangeLog_Write('Main.Order', $Order/OrderNumber, $OldStatus,
   getKey($Order/Status))`.

One `SUB_<Entity>_SetStatus` per entity owns its status changes, so the write cannot be missed.

## Pruning

| Document | What it does |
|---|---|
| `Core.SCE_ChangeLog_Prune_Guarded` | The scheduled event's microflow; guarded wrapper (`scheduled-jobs.md`). |
| `Core.SCE_ChangeLog_Prune` | `Cutoff = addDays([%BeginOfCurrentDay%], -@Core.CONST_ChangeLogRetentionDays)`; queues `SUB_ChangeLog_PruneBatch_Guarded` with `Cutoff` on `Core.BatchQueue`; logs Info. |
| `Core.SUB_ChangeLog_PruneBatch_Guarded` | Guarded wrapper around the batch; Critical on `Core.ChangeLog` on failure. |
| `Core.SUB_ChangeLog_PruneBatch` | Retrieves `ChangeLog[ChangedOn < $Cutoff]` with limit `@Core.CONST_BatchSize`, no offset; deletes the list; logs Info with the count; if the batch was full, queues the guarded batch again with the same `Cutoff`. |

Scheduled event `ChangeLog_Prune` → `Core.SCE_ChangeLog_Prune_Guarded`, daily 04:00 `Server`,
disabled in the model: Claude creates it with the suite's `jobs.mjs` and moves it into
`997. Scheduled Events` (`scheduled-jobs.md` → *Creating the event*), and `jobs.mjs show event`
reads it back. Register row: enabled in every environment (the Portal switches it on).

## Tests (Core → 995 Unit Tests/Change Log)

Written by `scaffold-verification`:

- `UT_SUB_ChangeLog_Write_StoresOldAndNewStatus`: calls the flow with literal values, retrieves
  the row by a unique `RecordKey` (`ut-changelog-<n>`), asserts each attribute.
- `UT_SUB_ChangeLog_PruneBatch_DeletesOnlyOlderRows`: creates one row dated 1900-01-01 and one
  dated 1900-01-03, calls the batch with cutoff 1900-01-02, asserts the first is gone and the
  second remains. A cutoff that far back means no real row matches, so the batch is never full
  and never queues itself during the test. The cutoff is a test value, never the constant's.
