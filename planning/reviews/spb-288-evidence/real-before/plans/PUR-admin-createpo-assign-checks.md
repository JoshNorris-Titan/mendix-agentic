# PUR — Apply "assign" checks to Administrators on Create PO

**Ticket:** none opened yet — relayed by Mike 2026-07-22. Rename this file to
`PUR-<real-ticket>-admin-createpo-assign-checks.md` once a ticket number exists.

**Decision (2026-07-22):** Option A — apply the workflow-assign check to Administrators;
do not apply the plant-assignment check. Ready to execute below.

## The ask, as relayed
> "Mike wants the same assign checks on admin... there are two checks (workflow assign and
> plant assignment) - if plant assignment is also followed then the admin will need to get
> assigned all the plants also so I think maybe it should just follow the workflow assign"

## Where this lives today
Both checks are enforced in one place: `PurchaseApprovals.ACT_CreatePO` (folder `User/Purchaser/Plant Purchaser/Flows`), inside `if not($isAdmin) then ... end if`. Today that whole block — **both checks** — is skipped entirely for Administrators. This was intentional at the time (see `plans/PUR-plant-purchaser-unauthorized-create-po.md`, acceptance criterion 4: "Administrators... can still create POs regardless of plant assignment"). Mike now wants that reopened.

Current relevant fragment (confirmed via `mxcli describe -p "Purchasing.mpr" microflow PurchaseApprovals.ACT_CreatePO`, 2026-07-22):
```
$Account = call microflow PurchaseApprovals.SUB_Account_GrabCurrentAccount() on error rollback;
$isAdmin = call microflow PurchaseApprovals.SUB_IsAdministrator(Account = $Account) on error rollback;
if not($isAdmin) then
  $UserPreferences = call microflow PurchaseApprovals.SUB_GetCreateUserPreferences(Account = $Account) on error rollback;
  retrieve $PlantList from $UserPreferences/PurchaseApprovals.UserPreferences_AssignedPlants;
  declare $IsAuthorized Boolean = true;
  loop $IteratorRequestItem in $RequestItemList
  begin
    retrieve $Plant from $IteratorRequestItem/PurchaseApprovals.RequestItem_Plant;
    $FoundPlant = find($PlantList, PlantNo = $Plant/PlantNo);
    if $FoundPlant != empty and $IteratorRequestItem/PurchaseApprovals.RequestItem_PlantPurchaser/Administration.Account = $Account then
      continue;
    else
      set $IsAuthorized = false;
      break;
    end if;
  end loop;
  if not($IsAuthorized) then
    show message 'You are not assigned to the plant for one or more selected items.' type Error;
    return;
  end if;
end if;
```

### What "the two checks" actually are
1. **Plant assignment** — `$FoundPlant != empty`: the item's `RequestItem_Plant` must be in the
   current user's own `UserPreferences_AssignedPlants` (a reference set on `UserPreferences`,
   maintained per-user, e.g. via `UserPreferences_NewEdit`).
2. **Workflow assign** — `RequestItem_PlantPurchaser/Administration.Account = $Account`: the
   item's `RequestItem_PlantPurchaser` (a `Reference` to `Administration.Account`) must point at
   the current user. This field is set by `PurchaseApprovals.SUB_AssignToMe` when a user clicks
   **"Assign to me"** on the Plant Purchaser dashboard (`AssignToMe_RequestItems_PurchaseTaskInbox`,
   wired to `Snippet_PPWorkbench_Request`) — that's the "claim" action, not something auto-derived.

### Why "just apply both, same as Plant Purchaser" doesn't work for Admin
`UserPreferences_AssignedPlants` is a real per-user list normal Plant Purchasers are deliberately
scoped to one or a few plants. Administrators aren't maintained that way today — nothing keeps an
Admin's `UserPreferences_AssignedPlants` in sync with the full plant list, and there's no reason
to start (it would mean touching every Admin's UserPreferences every time a plant is added).
That's the exact problem Josh flagged.

### Why "just apply workflow-assign" is well-defined (not just a workaround)
The claim mechanism already works for Admins today — confirmed via `mxcli describe`:
```
grant execute on microflow PurchaseApprovals.AssignToMe_RequestItems_PurchaseTaskInbox
  to PurchaseApprovals.Administrator, PurchaseApprovals.Approver,
     PurchaseApprovals.CorporatePurchaser, PurchaseApprovals.PlantPurchaser;
```
Administrators can already click "Assign to me" and have `RequestItem_PlantPurchaser` set to
their own account, exactly like a Plant Purchaser. So "follow the workflow assign" isn't a new
concept for Admin — it's reusing a button/microflow that already grants them access. The only
change is that `ACT_CreatePO` currently never checks it for Admins.

## Decision
**Apply the workflow-assign check to Admins; do not apply the plant-assignment check to Admins.**
Net effect: an Admin can create a PO for any item, on any plant, but only once they (or the
system) has recorded them as that item's `RequestItem_PlantPurchaser` — i.e. they've clicked
"Assign to me" first, same as a Plant Purchaser has to claim before creating a PO. This closes
the gap Mike is worried about (Admin acting on a task nobody handed them) without forcing
plant-list upkeep for every Administrator.

(Not pursuing: literal parity — both checks, no exception — which would require bulk-populating
every Admin's `UserPreferences_AssignedPlants` with all plants and keeping that in sync whenever
a plant is added. Ruled out as unnecessary maintenance overhead.)

## The fix
Add an `else` branch to the existing `if not($isAdmin) then ... end if` in `ACT_CreatePO`, so
Admins run the **same workflow-assign check**, minus the plant filter.

### Exact Studio Pro steps
1. Open `Purchasing.mpr` in Studio Pro 10.24, `Ctrl+D` → `ACT_CreatePO`
   (`PurchaseApprovals`, folder `User/Purchaser/Plant Purchaser/Flows`).
2. Find the exclusive split captioned **"is admin?"** (expression `$isAdmin`, or the inverse
   `not($isAdmin)` depending on how Studio Pro shows it — it's the split feeding the existing
   plant/assignment loop). Today its **true** (admin) branch just merges straight through with
   no activities. You're adding activities to that empty true branch.
3. On the **true (isAdmin)** branch, add:
   a. **Create variable** → name `IsAuthorized_Admin`, type `Boolean`, value `true`.
      (Use a distinct name from the non-admin branch's `$IsAuthorized` — they're in different
      branches so scoping isn't strictly required, but a distinct name avoids any ambiguity in
      Studio Pro's variable list.)
   b. **Loop** over `$RequestItemList`, iterator `IteratorRequestItem_Admin`. Inside the loop:
      - **Exclusive split** → Caption `Assigned to me?` → Expression:
        `$IteratorRequestItem_Admin/PurchaseApprovals.RequestItem_PlantPurchaser = $Account`
      - **true**: **Continue** activity.
      - **false**: **Change variable** → `IsAuthorized_Admin` = `false`, then **Break**.
   c. After the loop: **Exclusive split** → Caption `Authorized (Admin)?` → Expression:
      `not($IsAuthorized_Admin)`
      - **true**: **Show message** (type Error) →
        `'You are not assigned to this request item. Click "Assign to me" first.'`, then
        **End event**, no return value.
      - **false**: merge back into the main flow, at the same merge point the non-admin branch
        already uses (right before `SUB_ValidateApprovals_FromPlantPurchaser`).
4. Leave the existing non-admin (`not($isAdmin)`) branch completely untouched — it already does
   both checks correctly and is not part of this change.
5. `Ctrl+S`, then `Ctrl+Shift+B` (Check project) — expect zero new errors.

For reference, the intended logic as MDL (build as actual activities per steps above — don't
paste as text):
```
if not($isAdmin) then
  -- unchanged, existing plant + workflow-assign check
  ...
else
  declare $IsAuthorized_Admin Boolean = true;
  loop $IteratorRequestItem_Admin in $RequestItemList
  begin
    if $IteratorRequestItem_Admin/PurchaseApprovals.RequestItem_PlantPurchaser = $Account then
      continue;
    else
      set $IsAuthorized_Admin = false;
      break;
    end if;
  end loop;
  if not($IsAuthorized_Admin) then
    show message 'You are not assigned to this request item. Click "Assign to me" first.' type Error;
    return;
  end if;
end if;
```

### Gotchas
- Use `CREATE OR MODIFY`, not `REPLACE`, if hand-editing via MDL — `REPLACE` reassigns the UUID
  and breaks the existing `grant execute ... to PurchaseApprovals.PlantPurchaser` and the caller
  reference from `ACT_ApproveFromDetailView_PP`.
- `RequestItem_PlantPurchaser` is a plain `Reference` to `Administration.Account` — compare
  directly to `$Account`, no need for the `/Administration.Account` traversal used in the
  non-admin branch's expression (that traversal works but is redundant; either form is valid,
  keep it consistent with whichever the non-admin branch actually shows in Studio Pro).
- Don't touch `SUB_AssignToMe` / `AssignToMe_RequestItems_PurchaseTaskInbox` — already granted
  to `PurchaseApprovals.Administrator` and already does the right thing.
- This only affects `ACT_CreatePO`. `DS_GetRequestItems_PlantPurchaser` (the dashboard list
  microflow, already granted to Administrator) is unfiltered by plant or assignee by design —
  it shows every `PlantPurchasingReview` item to Admins so they can find and claim one. No
  change needed there; the new check only fires when they actually try to create the PO.
- If a batch of selected items includes some the Admin has claimed and some they haven't, the
  whole batch is rejected (same all-or-nothing behavior the non-admin branch already has) —
  don't special-case partial batches.

## Acceptance criteria
1. `mxcli describe -p "Purchasing.mpr" microflow PurchaseApprovals.ACT_CreatePO` shows the new
   `else` branch on the `isAdmin` split, containing the `RequestItem_PlantPurchaser = $Account`
   loop and its own authorized/error/return handling.
2. Manual repro: log in as an Administrator. Find (or create) a `RequestItem` at
   `Status = PlantPurchasingReview` with `RequestItem_PlantPurchaser` empty or set to a
   *different* account. Attempt Create PO for it → expect the new error message, no
   `PurchaseOrderHeader`/`PurchaseOrderItem` created (`mxcli oql --json` against a running app
   confirms no new PO row).
3. Manual repro: same Admin clicks **"Assign to me"** on that item (sets
   `RequestItem_PlantPurchaser` to the Admin's account) → Create PO → succeeds, **even though**
   the item's Plant is not in the Admin's `UserPreferences_AssignedPlants` (confirms the
   plant-assignment check is correctly skipped for Admins).
4. Regression: Plant Purchaser behavior is unchanged — both checks still apply exactly as
   before (existing acceptance criteria in `plans/PUR-plant-purchaser-unauthorized-create-po.md`
   still hold).
5. Regression: an Admin who has *not* claimed any items still sees every `PlantPurchasingReview`
   item on the dashboard (list is unfiltered, as today) — only the Create PO action itself is
   newly gated.

## Next step
Josh implements per "Exact Studio Pro steps" above, saves, runs a project consistency check,
then verifies against the acceptance criteria (read-only `mxcli describe` + manual repro).
