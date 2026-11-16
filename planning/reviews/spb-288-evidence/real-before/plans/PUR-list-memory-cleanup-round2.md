# PUR — List memory cleanup, round 2 (broader sweep)

## Context
Follow-up to `plans/PUR-list-memory-cleanup.md`. That round is verified applied (see
"Round 1 verification" below) except for one leftover item. This round is a full sweep of
every remaining loop-containing microflow in `PurchaseApprovals` (57 total) plus its 5
nanoflows and 2 workflows, checking for the same pattern: a list that's built to non-trivial
size and never cleared before the microflow ends.

## Round 1 verification (done via `mxcli describe microflow`, catalog refreshed first)
| Item | Status |
|---|---|
| `SUB_PurchaseOrderGrouping` — clear 3 lists before return | ✅ Confirmed |
| `SUB_CreateRequestFromExcelImport` — clear 3 lists after commit | ✅ Confirmed |
| `SUB_PurchaseOrderGrouping_2` — deleted | ✅ Confirmed (no callers, gone from catalog) |
| `DS_GetRequestsByItemStatus` — optional clear | ✅ Confirmed |
| `SUB_CreatePurchaseOrderItem` — remove dead `$PurchaseOrderItem_Commit` param | ❌ **Still outstanding** — signature still has 5 params, both call sites in `SUB_PurchaseOrderGrouping` still pass it. Not a memory risk anymore (the list gets cleared regardless), just leftover dead-parameter cruft. Rolled into item 7 below so it doesn't get lost. |

## New findings — confirmed via direct `mxcli describe microflow` inspection

### 1. `ACT_CreateDCPurchaseOrder` (folder `User/Purchaser/Plant Purchaser/Flows`)
SAP PO-posting action, called when a plant purchaser posts POs to SAP. Loops over every
not-yet-posted PO header (`$PurchaseOrderHeaderList_NotPosted`); inside the loop's nested
"Success" branch it loops again over that header's PO items and accumulates
`$RequestList_Commit` / `$RequestItemList_Commit` **across the entire outer loop** (i.e. every
request/item touched by every PO posted in this one run). Both are committed
(`commit $RequestList_Commit with events refresh`, `commit $RequestItemList_Commit with events
refresh`) near the end, then the microflow calls `ACT_RefreshPurchaserHelper` and shows a
page — neither list is cleared afterward.
- **Fix:** add `clear $RequestList_Commit;` and `clear $RequestItemList_Commit;` right after
  their two commits, before the `call microflow PurchaseApprovals.ACT_RefreshPurchaserHelper(...)` line.
- Optional/lower priority in the same microflow: `$PurchaseOrderHeaderList` and
  `$PurchaseOrderHeaderList_NotPosted` (retrieved near the top, used throughout, never
  cleared) — smaller scale (bounded to one purchaser's own POs), skip unless you want full
  coverage.

### 2. `ACT_PersistEmployee` (folder `DataConnectPersist/Employee/Flows`)
Admin-triggered full Employee sync between `DataConnect.Employees` and
`PurchaseApprovals.Employee` — processes the **entire** employee table both sides.
`$EmployeesList_DC`, `$EmployeeList_PurchaseApprovals`, `$EmployeeList_Update`, and
`$EmployeeList_Commit` are all built/committed and never cleared. (`$EmployeeList_Remove` is
correctly handled already — it goes through `delete $EmployeeList_Remove;`, an actual object
deletion, not a "list still referenced" issue.)
- **Fix:** add `clear` on `$EmployeesList_DC`, `$EmployeeList_PurchaseApprovals`,
  `$EmployeeList_Update`, `$EmployeeList_Commit` after the final
  `commit $EmployeeList_Commit with events refresh`, before/around the existing
  `subtract`/`delete` step (don't clear a list before something else still needs it — verify
  `$EmployeeList_PurchaseApprovals` and `$EmployeeList_Update` aren't read again after the
  point you insert the clear; `subtract($EmployeeList_PurchaseApprovals, $EmployeeList_Update)`
  runs right after the commit, so place those two clears *after* that subtract call, not
  before).

### 3. `ACT_PersistPlant` (folder `DataConnectPersist/Plant/Flows`)
Same pattern as #2 for the full Plant sync. `$PlantList_DC`, `$PlantList_PurchaseApprovals`,
`$PlantList_Update` are never cleared after `commit $PlantList_Update with events refresh`.
- **Fix:** add `clear $PlantList_DC;` and `clear $PlantList_Update;` right after the commit.
  `$PlantList_PurchaseApprovals` is still needed for the `subtract(...)` call right after —
  clear it *after* that subtract, same ordering caution as #2.

### 4. `ACT_UpdateRequestGRIRStatus` (folder `ScheduledEvent`)
Scheduled event — retrieves **every** `RequestItem` org-wide with `Status = PendingReceipt` on
every run, builds `$RequestList_Commit` / `$RequestItemList_Commit`, commits both, returns.
None of `$RequestItemList` (the original org-wide retrieve), `$RequestList_Commit`, or
`$RequestItemList_Commit` are cleared before `return;`.
- **Fix:** add `clear $RequestItemList;`, `clear $RequestList_Commit;`,
  `clear $RequestItemList_Commit;` right before the final `return;` (after both commits).

### 5. `SUB_UpdateEmailsBeforeSend` (folder `Notifications/Flows`)
Called from the scheduled-event submicroflow that sends queued emails. Retrieves **every**
`EmailOutput where Name = empty` org-wide each run, loops sending them, and returns without
clearing `$EmailList`.
- **Fix:** add `clear $EmailList;` right before the final `return;`.

### 6. `DS_GetMyOrganization` (folder `User/Manager/Flows/BuildManagerHelper`)
Builds a manager's full org hierarchy up to 5 levels deep into `$EmployeeList_Org` (can be
large for senior managers with wide org trees), then builds `$AccountList` from it and returns
only `$AccountList`. `$EmployeeList_Org` is dead weight from that point on and is never
cleared. (The early-return admin branch never touches `$EmployeeList_Org` — it stays empty in
that path, so no change needed there.)
- **Fix:** add `clear $EmployeeList_Org;` right before `return $AccountList;`.

### 7. Optional/low-priority cleanup (bundled with the outstanding round-1 item)
- **`SUB_CreatePurchaseOrderItem`** — still has the unused `$PurchaseOrderItem_Commit`
  parameter from round 1 (see verification table above). Remove it from the signature and
  from both call sites in `SUB_PurchaseOrderGrouping`.
- **`SUB_CreateDCPurchaseOrderHeader`** (folder `User/Purchaser/Plant Purchaser/Flows`) —
  confirmed via `mxcli describe microflow`: `$PurchaseOrderItmsList_Commit`,
  `$PurchaseOrderItmSchedsList_Commit`, and `$PurchaseOrderItmTexts_Commit` are populated in
  its loop (via `add`) but never committed, never returned, and never read again — the actual
  DataConnect objects are already linked via their association to `$NewPurchaseOrderHdrs`, and
  persistence happens later via the OData action in the caller (`ACT_CreateDCPurchaseOrder`).
  These three lists are dead accumulators, same smell as the `SUB_CreatePurchaseOrderItem`
  parameter. Also `$RequestItemList` in this same microflow is declared but never populated at
  all — a fully dead variable. Scope here is bounded to items-on-one-PO, so this is low
  severity — safe to either delete the three unused list variables entirely (cleaner) or add
  clears; recommend deleting since nothing downstream ever needs them.

## Acceptance criteria
Run `mxcli -p "$MPR" describe microflow PurchaseApprovals.<name>` for each and confirm:
- `ACT_CreateDCPurchaseOrder`: `clear $RequestList_Commit;` and `clear $RequestItemList_Commit;`
  appear after both commits, before the `ACT_RefreshPurchaserHelper` call.
- `ACT_PersistEmployee`: all four lists (`$EmployeesList_DC`, `$EmployeeList_PurchaseApprovals`,
  `$EmployeeList_Update`, `$EmployeeList_Commit`) show a `clear` after their point of last use.
- `ACT_PersistPlant`: `$PlantList_DC`, `$PlantList_PurchaseApprovals`, `$PlantList_Update` show
  a `clear` after their point of last use.
- `ACT_UpdateRequestGRIRStatus`: `$RequestItemList`, `$RequestList_Commit`,
  `$RequestItemList_Commit` all show a `clear` before the final `return;`.
- `SUB_UpdateEmailsBeforeSend`: `$EmailList` shows a `clear` before the final `return;`.
- `DS_GetMyOrganization`: `$EmployeeList_Org` shows a `clear` before `return $AccountList;`.
- `SUB_CreatePurchaseOrderItem`: signature has only 4 parameters (no
  `$PurchaseOrderItem_Commit`); `SUB_PurchaseOrderGrouping`'s two call sites no longer pass it.
- `SUB_CreateDCPurchaseOrderHeader`: the three unused `_Commit`/`_Texts` list variables and the
  dead `$RequestItemList` are either removed or explicitly cleared.
- Runtime/regression check: run a PO-to-SAP posting, the Employee sync, the Plant sync, the
  GRIR-status scheduled event (or trigger it manually), a queued-email send, and open the
  Manager dashboard ("My Organization" view) — all should behave identically to before (this
  is memory hygiene only, no intended behavior change).

## Risks / gotchas
- **Ordering matters** — in `ACT_PersistEmployee` and `ACT_PersistPlant`, don't clear
  `$EmployeeList_PurchaseApprovals`/`$PlantList_PurchaseApprovals` (or `$EmployeeList_Update`/
  `$PlantList_Update`) until *after* the `subtract(...)` call that still needs both of them —
  clearing too early will make the subtract return the wrong (or an empty) removal list, which
  would silently break the "remove employees/plants no longer in DataConnect" cleanup step.
- Use **CREATE OR MODIFY** (in-place edit), not delete/recreate, for every microflow touched.
- In `SUB_CreateDCPurchaseOrderHeader`, verify the three list variables are truly unread
  anywhere else in the microflow before deleting them outright (a quick visual check in Studio
  Pro of "find usages" on each variable is enough) — deleting is preferred over clearing here
  since they serve no purpose at all, but don't delete if a future edit already reads them.
- These are all memory-hygiene changes with no intended behavior change — if any runtime check
  above produces different results after the edit, stop and re-check that edit before moving
  on to the next one.
