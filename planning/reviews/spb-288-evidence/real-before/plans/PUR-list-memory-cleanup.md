# PUR — Audit: microflow lists that should be cleared after use

## Issue
Requested audit: find micro/nanoflows that build up lists which could hog memory after
they're no longer needed, and add explicit clearing.

## Investigation approach
Two areas were checked across the custom `PurchaseApprovals` module (297 microflows):

1. **The persistent "Helper" reference-set pattern** — `PurchaserHelper`, `ManagerDashboardHelper`,
   `ApproverHelper`, `PlantHelper` hold `ReferenceSet` associations (working lists of
   `Request`/`RequestItem`/`PlantHelper` per user) built up via `SUB_AddRequestToPurchaseHelper`
   / `SUB_AddRequestToManagerHelper` and torn down via `SUB_RemoveRequestFromPurchaseHelper`
   / `SUB_RemoveRequestFromManagerHelper`. This looked like the highest-risk candidate (a
   session-long, DB-backed list that only grows). **Result: no issue.** Every add/remove pair
   is routed through single choke-point microflows (`SUB_UpdatePurchaserHelperAfterUserAction`,
   `SUB_UpdateManagerHelperAfterUserAction`) that pair each add to one reference set with a
   symmetric remove from the other on every transition (assign/unassign/approve/reject), and
   callers of the Add and Remove submicroflows are the same handful of `ACT_` microflows — no
   asymmetric caller found. These are database-backed reference sets, not in-memory microflow
   variables, so Mendix also cleans up the rows automatically when the referenced `Request`/
   `RequestItem` is deleted. **No action needed on the Helper pattern.**

2. **Bulk/loop microflows that accumulate lists mid-loop** — checked the highest
   retrieve/loop-count microflows in the module (Excel import, PO grouping, user-preference
   sync, sorting, email building). Found two real gaps (below) plus one dead microflow and
   one low-priority data source.

## Root cause — confirmed findings

### Finding 1 (primary): `PurchaseApprovals.SUB_PurchaseOrderGrouping`
Folder `User/Purchaser/Plant Purchaser/Flows`. Called from `ACT_CreatePO` — this runs once
per "Create PO" action, looping over every `RequestItem` a plant purchaser selected (could be
a large batch).

- Declares three accumulator lists before the loop: `$PurchaseOrderHeaderList`,
  `$PurchaseOrderItemList`, `$PurchaseOrderItemTextList`.
- Loops over `$RequestItemList`, adding to `$PurchaseOrderHeaderList` every time a new PO
  header is created, and threading `$PurchaseOrderItemList` / `$PurchaseOrderItemTextList`
  into `SUB_CreatePurchaseOrderItem` as accumulator parameters.
- Ends with a bare `return;` — **no "Clear list" activity on any of the three lists.**
- Bonus finding: `SUB_CreatePurchaseOrderItem` (confirmed via `mxcli describe microflow`)
  takes `$PurchaseOrderItem_Commit` as a parameter but never reads it — it does its own
  `retrieve $PurchaseOrderItemList from $PurchaseOrderHeader/PurchaseApprovals.PurchaseOrderItem_PurchaseOrderHeader`
  and adds to *that* list instead. The `$PurchaseOrderItem_Commit` parameter is dead weight:
  `SUB_PurchaseOrderGrouping`'s `$PurchaseOrderItemList` grows every loop iteration for a
  value nothing ever consumes.

### Finding 2: `PurchaseApprovals.SUB_CreateRequestFromExcelImport`
Folder `ExcelImport`. Called from `ACT_ImportExcelRequest` — one call per Excel import,
looping over every imported row (potentially hundreds of lines).

- Declares `$RequestList_Commit`, `$RequestItemList_Commit`, `$RequestHelperList_Commit`,
  adds to all three every loop iteration, commits all three (`commit ... with events`) after
  the loop, then just returns.
- **No "Clear list" on any of the three lists after their commit.** Each can hold hundreds of
  now-committed objects that sit in memory for the rest of the microflow's own execution.

### Finding 3 (dead code, not a memory fix but found during the same investigation):
`PurchaseApprovals.SUB_PurchaseOrderGrouping_2` (same folder) has **zero callers**
(`mxcli callers PurchaseApprovals.SUB_PurchaseOrderGrouping_2` → "no callers found") and has
the same three-accumulator-list pattern against `DataConnect.*` entities. It's orphaned.

### Finding 4 (low priority, optional): `PurchaseApprovals.DS_GetRequestsByItemStatus`
A **data source microflow** (re-run on every grid refresh for Approver/CorporatePurchaser),
folder `User/Common/Flows`. In the "Plant Purchasing review, non-admin" branch it retrieves
the full unfiltered `$RequestList_ByPlant` (all requests org-wide matching the status), then
builds `$Requests_Filtered` in a loop and returns — `$RequestList_ByPlant` (and `$PlantsList`)
are never cleared. Low severity on any single run, but it re-runs on every grid refresh, so
it's a small recurring cost rather than a one-off. Include only if you want a broader sweep.

## The fix (Studio Pro steps for Josh)

1. **`SUB_PurchaseOrderGrouping`** — immediately before the final `return;`, add three
   **List Operations** activities (Change List → **Clear**) on `$PurchaseOrderHeaderList`,
   `$PurchaseOrderItemList`, and `$PurchaseOrderItemTextList`.
2. **`SUB_CreatePurchaseOrderItem`** — remove the unused `$PurchaseOrderItem_Commit` parameter
   from the microflow signature, and remove the now-invalid `PurchaseOrderItem_Commit = ...`
   argument from both call sites inside `SUB_PurchaseOrderGrouping` (the `case
   PurchaseApprovals.PurchaseOrderHeader` branch and the `else` branch). This also removes the
   only reason `$PurchaseOrderItemList` was being threaded through at all — double check after
   this change whether `$PurchaseOrderItemList` in `SUB_PurchaseOrderGrouping` is still used
   for anything; if not, it can be deleted entirely instead of cleared.
3. **`SUB_CreateRequestFromExcelImport`** — immediately after the three `commit ... with
   events` statements (and before `return;`), add three **List Operations → Clear** activities
   on `$RequestList_Commit`, `$RequestItemList_Commit`, `$RequestHelperList_Commit`.
4. **`SUB_PurchaseOrderGrouping_2`** — confirm it's genuinely unused (re-check `mxcli callers`
   after any other changes land, in case something new started calling it), then delete it.
5. **Optional — `DS_GetRequestsByItemStatus`** — add a **List Operations → Clear** on
   `$RequestList_ByPlant` right after the loop that builds `$Requests_Filtered`, before the
   `return $Requests_Filtered;`.

## Acceptance criteria
- `mxcli describe microflow PurchaseApprovals.SUB_PurchaseOrderGrouping` shows a `ListOperationAction`
  (Clear) on each of `$PurchaseOrderHeaderList`, `$PurchaseOrderItemList`,
  `$PurchaseOrderItemTextList` right before the final `return`.
- `mxcli describe microflow PurchaseApprovals.SUB_CreatePurchaseOrderItem` shows the signature
  with only 4 parameters (`PurchaseOrderHeader`, `RequestItem`, `Request`,
  `PurchaseOrderItemTextList`) — no `PurchaseOrderItem_Commit`.
- `mxcli describe microflow PurchaseApprovals.SUB_CreateRequestFromExcelImport` shows a
  `ListOperationAction` (Clear) on each of `$RequestList_Commit`, `$RequestItemList_Commit`,
  `$RequestHelperList_Commit` after the three commits.
- `mxcli callers PurchaseApprovals.SUB_PurchaseOrderGrouping_2` still returns "no callers
  found" immediately before deleting it; after deletion, `SELECT QualifiedName FROM
  CATALOG.MICROFLOWS WHERE Name = 'SUB_PurchaseOrderGrouping_2'` (after a catalog refresh)
  returns no rows.
- Runtime check: run a PO-creation action covering several request items, and run an Excel
  import of several rows — both complete successfully with no functional change (this is a
  memory-hygiene change, not a behavior change).

## Risks / gotchas
- Use **CREATE OR MODIFY** (in-place edit in Studio Pro), not delete/recreate, for the
  microflows being edited — deleting and recreating `SUB_CreatePurchaseOrderItem` would
  change its UUID and break the two call references in `SUB_PurchaseOrderGrouping`.
- When removing the `$PurchaseOrderItem_Commit` parameter, update **both** call sites in
  `SUB_PurchaseOrderGrouping` (the "PO already exists for this grouping" branch and the "new
  PO header" branch) — it's called twice in that microflow.
- Clearing a list only helps if nothing downstream still needs it — double-check there are no
  activities after the loop in any of these microflows (beyond the commit and the final
  return) that still reference the list being cleared.
- This is a memory-hygiene / cleanup change with no intended behavior change — if a runtime
  test shows different PO or import results after the fix, stop and re-check the edit before
  proceeding.
