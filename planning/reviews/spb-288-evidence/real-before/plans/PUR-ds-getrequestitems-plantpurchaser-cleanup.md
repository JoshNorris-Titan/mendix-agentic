# PUR — Fix the "no account filtering" bug in DS_GetRequestItems_PlantPurchaser

## Issue
Flagged during the microflow-annotation documentation pass (`Purchase req annotations.md`,
`DS_GetRequestItems_PlantPurchaser` row, marked **UPDATED [LIKELY BUG]**): the microflow
computes the current account but never uses it to filter — it returns every `RequestItem` in
`PlantPurchasingReview` status **for every user**, org-wide.

## Investigation — this is dead code, not a live data leak

Confirmed via `mxcli describe microflow PurchaseApprovals.DS_GetRequestItems_PlantPurchaser`:

```
create or modify microflow PurchaseApprovals.DS_GetRequestItems_PlantPurchaser ()
returns List of PurchaseApprovals.RequestItem as $RequestItemList
folder 'User/Purchaser/Plant Purchaser/Flows'
begin
  @annotation 'Add logic here for how to select request items for account(ie purchasinggroups, etc)'
  $Account = call microflow PurchaseApprovals.SUB_Account_GrabCurrentAccount() on error rollback;
  declare $PlantPurchasingReview enum PurchaseApprovals.ENUM_RequestItemStatus = PurchaseApprovals.ENUM_RequestItemStatus.PlantPurchasingReview;
  retrieve $RequestItemList_PlantPurchasingReview from PurchaseApprovals.RequestItem
    where Status = $PlantPurchasingReview
    sort by PurchaseApprovals.Request.RequestID asc;
  return $RequestItemList_PlantPurchasingReview;
end;
```

`$Account` is retrieved and then never referenced anywhere else in the flow — the `where`
clause is a bare status filter. The microflow's own annotation is a **developer TODO left
in place**, not a finished description: *"Add logic here for how to select request items for
account (ie purchasinggroups, etc)"*.

**But this microflow is never called from anywhere:**
- `mxcli -p "$MPR" callers PurchaseApprovals.DS_GetRequestItems_PlantPurchaser` → no callers
  found.
- `mxcli -c "SELECT ... FROM CATALOG.REFS WHERE TargetName LIKE '%DS_GetRequestItems_PlantPurchaser%'"`
  → 0 rows.
- `mxcli -c "SHOW IMPACT OF PurchaseApprovals.DS_GetRequestItems_PlantPurchaser"` →
  `(no impact - element is not referenced)`.

It isn't wired to any page's data source, any widget, or any other microflow. **No user has
ever seen this unfiltered list** — it's an abandoned first attempt, not a live bug.

The real, currently-live equivalent already does this correctly:
`PurchaseApprovals.DS_OpenTasks` (called by `DS_BuildPurchaserHelper`, which feeds the
Plant Purchaser dashboard via `ACT_RefreshPurchaserHelper`) delegates to
`PurchaseApprovals.DS_GetRequestsByItemStatus`, which — confirmed via `mxcli describe` — has a
dedicated `PlantPurchasingReview AND not(IsAdmin)` branch that filters by
`UserPreferences_AssignedPlants`, with Administrators correctly bypassing the filter (matching
the same convention used and re-verified in `plans/PUR-plant-purchaser-unauthorized-create-po.md`
and `plans/PUR-admin-createpo-assign-checks.md`). That live code path is not affected by this
issue and needs no change.

## The fix

Since the "bug" is in unused, superseded code, **the correct fix is to delete
`DS_GetRequestItems_PlantPurchaser`** rather than complete its logic — finishing it would just
create a second, redundant implementation of filtering that `DS_GetRequestsByItemStatus`
already does correctly and is what's actually live. Per this project's own quality convention
(no orphaned/unused elements), removing it is the right call.

### Exact Studio Pro steps
1. Open `Purchasing.mpr` in Studio Pro 10.24, `Ctrl+D` → `DS_GetRequestItems_PlantPurchaser`
   (`PurchaseApprovals`, folder `User/Purchaser/Plant Purchaser/Flows`).
2. Before deleting, do one manual "Find usages" (right-click the microflow in the Project
   Explorer → **Find usages**) as a final live confirmation inside Studio Pro itself — this
   plan's `mxcli`/`SHOW IMPACT OF` checks are read-only-model-accurate, but a Studio Pro-native
   double-check costs nothing and catches anything (e.g. a security/role reference) the
   catalog queries might not model.
3. If Find usages confirms zero references: delete the microflow.
4. `Ctrl+S`, then `Ctrl+Shift+B` (Check project) — expect zero new errors (a deletion can only
   break something if it *was* referenced, which step 2 just ruled out).

### If you'd rather keep it instead of deleting
If there's a reason to keep this microflow around (e.g. you know of a near-term plan to wire
it up differently than `DS_OpenTasks`), the fix — matching the exact pattern already
established in this codebase — is:

```
$Account = call microflow PurchaseApprovals.SUB_Account_GrabCurrentAccount() on error rollback;
$IsAdmin = call microflow PurchaseApprovals.SUB_IsAdministrator(Account = $Account) on error rollback;
declare $PlantPurchasingReview enum PurchaseApprovals.ENUM_RequestItemStatus = PurchaseApprovals.ENUM_RequestItemStatus.PlantPurchasingReview;
if $IsAdmin then
  retrieve $RequestItemList_PlantPurchasingReview from PurchaseApprovals.RequestItem
    where Status = $PlantPurchasingReview
    sort by PurchaseApprovals.Request.RequestID asc;
else
  $UserPreferences = call microflow PurchaseApprovals.SUB_GetCreateUserPreferences(Account = $Account) on error rollback;
  retrieve $AssignedPlants from $UserPreferences/PurchaseApprovals.UserPreferences_AssignedPlants;
  retrieve $AllPlantPurchasingReview from PurchaseApprovals.RequestItem
    where Status = $PlantPurchasingReview
    sort by PurchaseApprovals.Request.RequestID asc;
  $RequestItemList_PlantPurchasingReview = create list of PurchaseApprovals.RequestItem;
  loop $IteratorRequestItem in $AllPlantPurchasingReview
  begin
    retrieve $ItemPlant from $IteratorRequestItem/PurchaseApprovals.RequestItem_Plant;
    if find($AssignedPlants, $currentObject = $ItemPlant) != empty then
      add $IteratorRequestItem to $RequestItemList_PlantPurchasingReview;
    end if;
  end loop;
end if;
return $RequestItemList_PlantPurchasingReview;
```
This mirrors `DS_GetRequestsByItemStatus`'s existing Admin-bypass + `AssignedPlants`-match
pattern exactly, for consistency. But given `DS_OpenTasks` already covers this need and is
live, **deletion is the recommended path** unless you have a specific reason to keep a second,
item-level (vs. request-level) variant.

## Acceptance criteria
- **If deleted:** `mxcli -c "SELECT QualifiedName FROM CATALOG.MICROFLOWS WHERE Name =
  'DS_GetRequestItems_PlantPurchaser'"` (after a catalog refresh) returns no rows.
  `mxcli lint -p "$MPR"` shows no new errors from the removal.
- **If kept/fixed instead:** `mxcli describe microflow
  PurchaseApprovals.DS_GetRequestItems_PlantPurchaser` shows the `IsAdmin` branch and the
  `AssignedPlants`-match filter loop in the non-admin branch, matching the snippet above.
- Either way: `mxcli -c "SHOW IMPACT OF PurchaseApprovals.DS_GetRequestItems_PlantPurchaser"`
  re-run after the change still shows no unexpected new references (a deletion should show the
  element gone entirely; a fix should show it's still unreferenced unless you've also wired it
  up somewhere new).

## Risks / gotchas
- This is currently dead code with zero blast radius — there is no user-facing regression risk
  either way (deleting something nothing calls can't break anything; fixing something nothing
  calls doesn't change any running behavior). The only real risk is deleting the wrong element
  by mistake — double-check the qualified name and folder (`User/Purchaser/Plant Purchaser/Flows`)
  before deleting.
- If you choose to keep/fix it, use `CREATE OR MODIFY`, not `REPLACE`, so its UUID is preserved
  (harmless here since nothing references it today, but good hygiene regardless).
- Update the row in `Purchase req annotations.md` once you decide: if deleted, mark it
  **REMOVED** (same convention already used for `SUB_HasSubordinates`); if fixed instead,
  update the description to reflect the real filtering logic and mark it Done in the tracking
  table.
