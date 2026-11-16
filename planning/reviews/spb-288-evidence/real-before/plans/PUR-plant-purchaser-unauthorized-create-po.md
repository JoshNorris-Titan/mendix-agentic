# PUR — Plant Purchaser can create a PO for Requests outside their assignment

## Reported issue
"Plant Purchaser - create PO allows them to go into the popup for creating PO when they
aren't assigned."

## Root cause

The "Create PO" action path has **no server-side authorization check at all**. Every place
that can trigger it only relies on which tab/list happened to be showing the item on the
client — there is nothing in the microflow logic itself that verifies the current Plant
Purchaser is actually assigned to the Plant (or the Request) they're creating a PO for.

### How "Create PO" is reachable

`PurchaseApprovals.PlantPurchasingDashboard` ("Plant Purchaser Inbox") has three tabs, **all
of which show a "Create PO" button**, and all of which call `ACT_CreatePO` directly with the
selected items:

- **My open tasks** — `DS_MyTasks`: items where `Request_PlantPurchaser = [%CurrentUser%]`
- **All open tasks** — `DS_OpenTasks` output directly: every open item in the user's
  *assigned plants*, regardless of who (if anyone) it's assigned to
- **Unassigned tasks** — `DS_UnassignedTasks`: items where `Request_PlantPurchaser = empty`

Each row in these tabs (`Snippet_PlantPurchaser_RequestItems`) also has a per-item button
that does `show_page PurchaseApprovals.RequestItem_PlantPurchaser_View` — a single-item
"Review Request Item" popup with a **"Create PO" button** (`Action:
microflow PurchaseApprovals.ACT_ApproveFromDetailView_PP`), reachable from **all three
tabs**, not just "My open tasks."

So a Plant Purchaser can open the Create PO popup — bulk from the dashboard, or single-item
from the detail view — for any Request Item in "All open tasks" or "Unassigned tasks", i.e.
items **not assigned to them personally** (`Request_PlantPurchaser` is empty or someone
else). That much may or may not be intended (see "Open question" below). The part that is
clearly a bug: **nothing downstream checks even Plant-level assignment**, so the gap is not
just "not assigned to this request" but potentially "not assigned to this Plant at all" if
the item ever reaches the client for any other reason (stale list, direct navigation, etc.):

- `PurchaseApprovals.ACT_CreatePO` — only calls
  `SUB_ValidateApprovals_FromPlantPurchaser`, which **only checks that the awarded price is
  within the allowed variance** (`SUB_UpdateAwardedPriceInRange`). No plant or assignment
  check.
- `PurchaseApprovals.ACT_ApproveFromDetailView_PP` (the single-item path) — builds a
  one-item list and calls `ACT_CreatePO` directly. No check at all.
- `PurchaseApprovals.SUB_ValidateApproval` (used by the Corporate Purchaser side) — same
  pattern, only validates awarded vendor / price range, never assignment.
- Entity access: `grant PurchaseApprovals.PlantPurchaser on PurchaseApprovals.RequestItem
  (delete, read (...), write (...))` has **no `where` clause** — compare to `Requester`'s
  grant, which has `where '[System.owner=''[%CurrentUser%]'']'`. So there's no entity-level
  safety net either; a Plant Purchaser has full read/write on every `RequestItem` row in the
  system. The *only* thing narrowing what they can act on is the Plant filter applied
  client-side in `DS_GetRequestsByItemStatus` (via
  `UserPreferences_AssignedPlants`) — and that filter is never re-checked once you're inside
  the Create PO action itself.

Net effect: the "assigned plants" concept (`UserPreferences_AssignedPlants`, a
`ReferenceSet` from `UserPreferences` to `Plant`) is enforced **only when building the
dashboard list**, not when the action actually executes. Anything that gets a Plant
Purchaser into the popup for an item outside their assignment — including, at minimum, the
"All open tasks" / "Unassigned tasks" tabs showing items not personally assigned to them —
will let them complete the PO with no error.

(Checked and ruled out as a separate cause: the self-service "Plant Favorites" feature
(`ACT_AddPlantUserFavorite` / `PlantSelectionFromPreferences_View`) writes to a *different*
entity, `UserFavorites`, not `UserPreferences_AssignedPlants` — so favoriting a plant does
not expand a user's real assignment. Good, but it means the real `AssignedPlants` gap above
is the one to fix.)

### Open question for Josh (business rule, not a code fact) — RESOLVED 2026-07-20
Answered: Create PO must be restricted to **"assigned to me only."** A Plant Purchaser
assigned to Plant X but *not* personally assigned the request must not be able to create a
PO for it — including items in "All open tasks" (assigned to someone else) and "Unassigned
tasks" (not assigned to anyone yet). This was confirmed as a live gap: after the Plant-level
fix below shipped, a tester (assigned to the right plant, but not the request) was still able
to create a PO. See "Addendum" below for the follow-up fix that closes this.

## The fix

Add a real authorization check inside `PurchaseApprovals.ACT_CreatePO`, before anything is
created, so it's enforced no matter which UI path got the user there (dashboard bulk button,
either detail-view popup, future entry points).

Use the app's own existing helper for "get the current user's Account" —
`PurchaseApprovals.SUB_Account_GrabCurrentAccount` (folder `Global/Flows`, no parameters,
returns `Administration.Account`, already granted to `PlantPurchaser`). It wraps Studio
Pro's built-in `$currentUser` system variable + a cast to `Administration.Account`, and is
already used elsewhere in this app (e.g. `PlantPurchasingDashboard`) — reuse it rather than
inventing a new way to get the current user.

### Exact Studio Pro steps

1. Open `Purchasing.mpr` in Studio Pro 10.24.
2. `Ctrl+D` (Find in App) → type `ACT_CreatePO` → open
   `PurchaseApprovals.ACT_CreatePO` (folder `User/Purchaser/Plant Purchaser/Flows`).
3. The flow currently starts with a call to `SUB_ValidateApprovals_FromPlantPurchaser`
   right after the Start event. You're going to insert new activities **between the Start
   event and that first call**. Drag each activity from the Toolbox and drop it directly on
   the connector line at that point — Studio Pro will auto-splice it in and reconnect the
   line for you. Build them in this order:

   a. **Microflow call** → search/select `SUB_Account_GrabCurrentAccount` → no parameters to
      map → in the Output tab, name the output variable `Account`.

   b. **Microflow call** → select `SUB_IsAdministrator` → map parameter `Account` = `$Account`
      → output variable `IsAdmin`.

   c. **Exclusive split (decision)** → Caption `Is Admin?` → Expression:
      `$IsAdmin`
      - **true** branch: connect it straight back into the main flow, merging right before
        the existing `SUB_ValidateApprovals_FromPlantPurchaser` call (admins skip the plant
        check entirely).
      - **false** branch: continue building on this branch with steps d–h below.

   d. (on the **false**/not-admin branch) **Microflow call** → select
      `SUB_GetCreateUserPreferences` → map parameter `Account` = `$Account` → output
      variable `UserPreferences`.

   e. **Retrieve** activity → Source: `Association` → From object `$UserPreferences` →
      Association `PurchaseApprovals.UserPreferences_AssignedPlants` → output variable
      `AssignedPlants` (a list of `PurchaseApprovals.Plant`).

   f. **Create variable** activity → Variable name `IsAuthorized`, Type `Boolean`, Value
      `true`.

   g. **Loop** activity over `$RequestItemList`, iterator variable name `IteratorRequestItem`.
      Inside the loop:
      - **Retrieve** activity → Source: `Association` → From object
        `$IteratorRequestItem` → Association `PurchaseApprovals.RequestItem_Plant` →
        output variable `ItemPlant` (single `PurchaseApprovals.Plant` object, since it's a
        Reference not a Reference Set).
      - **Exclusive split (decision)** → Caption `Plant assigned?` → Expression:
        `find($AssignedPlants, $currentObject = $ItemPlant) = empty`
        (this mirrors the exact same `find(...)` pattern already used in
        `DS_GetRequestsByItemStatus` for the dashboard filter — consistent with the rest of
        the app)
        - **true** (no match found → not authorized): **Change variable** activity →
          `IsAuthorized` = `false`, then a **Break** (loop end) activity to exit the loop
          immediately.
        - **false** (match found): a **Continue** activity to go to the next iteration.

   h. (after the loop, back on the false/not-admin branch) **Exclusive split (decision)** →
      Caption `Authorized?` → Expression: `not($IsAuthorized)`
      - **true** (not authorized): **Show message** activity → type `Error`, message
        `'You are not assigned to the plant for one or more selected items.'` → then an
        **End event** with no return value (this microflow has no return type — just stop
        here, before anything is created).
      - **false** (authorized): merge back into the main flow, right before the existing
        `SUB_ValidateApprovals_FromPlantPurchaser` call — same merge point as the admin
        `true` branch from step c.

4. Leave everything after that merge point untouched: the existing
   `SUB_ValidateApprovals_FromPlantPurchaser` call, the `Is Valid?` / `Request Items?`
   decisions, `PurchaserOrderHelper` creation, `SUB_PurchaseOrderGrouping`, and
   `show page CreatePurchaseOrder_View`.
5. `Ctrl+S` to save, then run a project consistency check (`Ctrl+Shift+B` or the "Check
   project" toolbar button) — expect zero new errors.

For reference, here's the logic written out as MDL (this is just to make the intended
structure concrete — build it as actual microflow activities in Studio Pro per the steps
above, don't paste this as text anywhere):

```
$Account = call microflow PurchaseApprovals.SUB_Account_GrabCurrentAccount() on error rollback;
$IsAdmin = call microflow PurchaseApprovals.SUB_IsAdministrator(Account = $Account) on error rollback;
if not($IsAdmin) then
  $UserPreferences = call microflow PurchaseApprovals.SUB_GetCreateUserPreferences(Account = $Account) on error rollback;
  retrieve $AssignedPlants from $UserPreferences/PurchaseApprovals.UserPreferences_AssignedPlants;
  declare $IsAuthorized Boolean = true;
  loop $IteratorRequestItem in $RequestItemList
  begin
    retrieve $ItemPlant from $IteratorRequestItem/PurchaseApprovals.RequestItem_Plant;
    if find($AssignedPlants, $currentObject = $ItemPlant) = empty then
      set $IsAuthorized = false;
      break;
    else
      continue;
    end if;
  end loop;
  if not($IsAuthorized) then
    show message 'You are not assigned to the plant for one or more selected items.' type Error;
    return;
  end if;
end if;
```

### Gotchas
- Use `CREATE OR MODIFY` (not `REPLACE`) if you hand-edit via MDL — `REPLACE` reassigns the
  UUID and will break the existing `grant execute ... to PurchaseApprovals.PlantPurchaser`
  and the caller reference from `ACT_ApproveFromDetailView_PP`.
- `not(...)` needs parentheses around its argument in MDL.
- `RequestItem_Plant` and `UserPreferences_AssignedPlants` are both real, direct
  associations already used elsewhere in the app (confirmed via `CATALOG.ASSOCIATIONS`) —
  no domain model change needed, this is pure microflow logic.
- Don't confuse `UserPreferences_AssignedPlants` (authorization) with `UserPreferences_DefaultPlants`
  (a single default-value preference, edited on the admin-only `UserPreferences_NewEdit`
  page) or `UserFavorites` (self-service "Plant Favorites" — cosmetic only). All three are
  separate associations/entities in this model; only `AssignedPlants` should gate Create PO.

## Acceptance criteria
1. `mxcli describe -p "Purchasing.mpr" microflow PurchaseApprovals.ACT_CreatePO` shows the
   new `SUB_IsAdministrator` / `SUB_GetCreateUserPreferences` / plant-match loop before the
   existing `SUB_ValidateApprovals_FromPlantPurchaser` call.
2. Manual/OQL repro:
   - Find (or set up) a Plant Purchaser account whose `UserPreferences_AssignedPlants` does
     **not** include some Plant `X`, and a `Request`/`RequestItem` with `Status =
     PlantPurchasingReview` and `RequestItem_Plant = X`.
   - Confirm that item does **not** appear on that user's dashboard tabs (expected, already
     true today).
   - Attempt to trigger `ACT_CreatePO` for that item as that user (e.g. via the detail-view
     popup if reachable, or by confirming the microflow call directly rejects it) — expect
     the error message and no `PurchaseOrderHeader`/`PurchaseOrderItem` created.
   - `mxcli oql --json "SELECT * FROM PurchaseApprovals.PurchaseOrderHeader WHERE ..."`
     against a running app should show no new PO was created for that attempt.
3. Regression: a Plant Purchaser correctly assigned to Plant `X` can still create a PO for
   items in Plant `X` exactly as before (from any tab, and from the detail-view popup).
4. Administrators (`SUB_IsAdministrator` = true) are unaffected — can still create POs
   regardless of plant assignment, matching the existing "we want Admins to be able to see
   all requests as a plant purchaser" comment in `DS_GetRequestsByItemStatus`.

## Addendum (2026-07-20) — request-level assignment check

**Status:** the Plant-level fix above shipped and was verified in place (`mxcli describe`
confirms the plant loop is live, `mxcli lint` clean). But a tester reported they could still
create a PO for a request **not personally assigned to them** — confirming the "Open
question" above needed a "yes, restrict to assigned-to-me" answer, which is now decided.

### Root cause of the remaining gap
The current `ACT_CreatePO` loop only checks Plant membership
(`find($PlantList, PlantNo = $Plant/PlantNo)`). It never checks
`PurchaseApprovals.RequestItem_PlantPurchaser` (a `Reference` from `RequestItem` to
`Administration.Account`, confirmed via `CATALOG.ASSOCIATIONS` — kept in sync per-item by
`PurchaseApprovals.SUB_AssignToMe`, which sets it when a Plant Purchaser assigns themselves
an item at `PlantPurchasingReview` status). Anyone assigned to the same plant as an item can
create its PO, whether or not the item is assigned to them, or is assigned to someone else.

The app already has a working "claim" flow for this — `PurchaseApprovals.
AssignToMe_RequestItems_PurchaseTaskInbox` → `SUB_AssignToMe`, wired to the **"Assign to
me"** button on `Snippet_PPWorkbench_Request` (visible on all three PlantPurchasingDashboard
tabs) — already granted to `PlantPurchaser`. No new UI/assignment microflow is needed; this
fix only tightens the check inside `ACT_CreatePO` itself, so unassigned/other-assigned items
route users through the existing "Assign to me" button first.

### Exact Studio Pro steps
Verified 2026-07-20 against the current `ACT_CreatePO` (post-pull, `mxcli describe` — see
below) — these are the **actual** names in the microflow, not placeholders. This is a
**one-expression edit** — no new activities.

Current relevant fragment (inside `loop $IteratorRequestItem in $RequestItemList`):
```
retrieve $Plant from $IteratorRequestItem/PurchaseApprovals.RequestItem_Plant;
$FoundPlant = find($PlantList, PlantNo = $Plant/PlantNo);
@caption 'Found plant?'
if $FoundPlant != empty then
  continue;
else
  set $IsAuthorized = false;
  break;
end if;
```

1. Open `Purchasing.mpr` in Studio Pro 10.24, `Ctrl+D` → `ACT_CreatePO`.
2. Inside the loop over `$RequestItemList`, open the exclusive split captioned
   **`Found plant?`** (expression currently `$FoundPlant != empty`).
3. Change its expression to:
   ```
   $FoundPlant != empty and $IteratorRequestItem/PurchaseApprovals.RequestItem_PlantPurchaser = $Account
   ```
   That's it — `$FoundPlant`, `$IteratorRequestItem`, and `$Account` are exactly the variable
   names already in the microflow, so no renaming is needed anywhere else.
4. Leave the **true**/**false** branches exactly as they are (true → `continue`; false →
   `set $IsAuthorized = false` then `break`) — only the split's expression changes.
5. Optional but recommended: the caption `Found plant?` no longer fully describes the check —
   rename it to something like `Found plant & assigned to me?`.
6. Optional but recommended: update the error message shown at the end (currently `'You are
   not assigned to the plant for one or more selected items.'`, in the `Autorized?` [sic —
   pre-existing typo in the caption, not introduced by you, safe to leave or fix either way]
   decision's true branch) to also cover this case, e.g. `'You are not assigned to one or
   more selected items.'`, since it's no longer only a plant mismatch.
7. `Ctrl+S`, then `Ctrl+Shift+B` (Check project) — expect zero new errors.

### Gotchas
- `RequestItem_PlantPurchaser` is the **item-level** assignment field, not
  `Request_PlantPurchaser` (request-level — used by `DS_MyTasks`/`DS_UnassignedTasks` to
  build the dashboard tabs). Use `RequestItem_PlantPurchaser` here since `ACT_CreatePO`
  already loops per-item and this is the field `SUB_AssignToMe` writes for
  `PlantPurchasingReview` items — don't add an extra Retrieve through `Request` when the
  item already has its own reference.
- If `RequestItem_PlantPurchaser` is empty (unclaimed item), the `=` comparison to `$Account`
  is false, so it's correctly treated as "not authorized" — no special-case needed for empty.
- Don't touch `SUB_AssignToMe`, `AssignToMe_RequestItems_PurchaseTaskInbox`, or the "Assign
  to me" button — they're already correct and already granted to `PlantPurchaser`.

### Acceptance criteria (addendum)
1. `mxcli describe -p "Purchasing.mpr" microflow PurchaseApprovals.ACT_CreatePO` shows the
   `Found plant?` decision's expression as
   `$FoundPlant != empty and $IteratorRequestItem/PurchaseApprovals.RequestItem_PlantPurchaser = $Account`.
2. Manual repro: as a Plant Purchaser assigned to Plant X, open "All open tasks" and select
   an item at Plant X assigned to a *different* Plant Purchaser → Create PO → expect the
   error message and no `PurchaseOrderHeader`/`PurchaseOrderItem` created (confirm via
   `mxcli oql --json` against a running app).
3. Manual repro: same user, select an unassigned item ("Unassigned tasks" tab) at Plant X →
   Create PO without first clicking "Assign to me" → expect the same rejection.
4. Regression: same user clicks "Assign to me" on that unassigned item first (moves it to
   "My open tasks"), then Create PO → succeeds, exactly as before.
5. Regression: Administrators unaffected — still bypass both the plant and assignment checks
   entirely (the `$IsAdmin` branch is untouched by this addendum).
