# Close the two remaining validation gaps found in the CP/PP audit

## Context

`PUR-consolidate-request-validation.md` (commits `31e8e48b`, `b82f491d`) introduced
`SUB_ValidateRequest_Header` / `SUB_ValidateRequest_Item` and wired them into
`ACT_SaveRequest_CorpPurchaserView` and both Submit paths. That plan explicitly called out two
follow-ups as out of scope:

- `ACT_Approve` — untouched, still gates on the old awarded-price check only, and its own legacy
  Purchasing Org/Description/MFG Part# check runs **after** `SUB_AdvanceRequestItem` and `commit`
  have already executed. Same bug class `b82f491d`'s title claims to fix, still present here.
- `SUB_ValidateApprovals_FromPlantPurchaser` (the Create PO gate, called from `ACT_CreatePO`) —
  still only runs the old 3 legacy checks, never calls the new validators.

Josh asked for both to be closed now, with two explicit scope decisions:
- `ACT_SaveRequest_CorpPurchaserView`'s item scope should be filtered by status (not "all items on
  the Request" as the prior plan chose), to `CorporatePurchasingReview` **and** `PlantPurchasingReview`
  — the CP/PP-editable statuses.
- Create PO's validation should cover only the items actually passed in for PO creation (per parent
  Request), not every item on the request.
- Leave `SUB_ValidateRequest_Item`'s MFG Part#/Drawing# nesting (the "rule 10" finding) as-is.
- Everything else from the audit (dead-code cleanup, wording) is out of scope.

## Change 1 — `ACT_Approve`: validate before advance/commit

Folder `User/Common/Approve/Reject`. Current shape (confirmed live via `ped_read_document`):

```
call ACT_SaveRequest
if RequestItemList != empty then
  $Valid = call SUB_ValidateApproval(...)          # awarded price/vendor check — unchanged
  if $Valid then
    loop RequestItemList → call SUB_AdvanceRequestItem     # <- advances workflow task
    commit RequestItemList with events
    call SUB_SetRequestHeaderStatus
    if Request_PurchasingOrg != empty then                  # <- legacy check, TOO LATE
      loop RequestItemList → MFGPartNo/Description check, break on first failure
      if ItemCheckValid then
        change Request refresh
        branch on $ENUM_RequestItemStatus = PendingApproval → manager vs purchaser helper update, email, return
      else return
    else validation feedback PurchasingOrg; return
  else return
else show message; return
```

New shape — move the new validators ahead of the advance/commit block, replacing the legacy
Purchasing-Org/MFG-Part/Description check entirely (superseded by `SUB_ValidateRequest_Header` /
`SUB_ValidateRequest_Item`, same substitution already done in the other 3 callers):

```
call ACT_SaveRequest
if RequestItemList != empty then
  $Valid = call SUB_ValidateApproval(...)          # unchanged
  if $Valid then
    $RequestValid = call SUB_ValidateRequest_Header(Request, RequestItemList)
    loop RequestItemList → $ItemValid = call SUB_ValidateRequest_Item(Request, item)
                            $RequestValid = $RequestValid and $ItemValid
    if $RequestValid then
      loop RequestItemList → call SUB_AdvanceRequestItem
      commit RequestItemList with events
      call SUB_SetRequestHeaderStatus
      change Request refresh
      branch on $ENUM_RequestItemStatus = PendingApproval → (unchanged: manager vs purchaser helper update, email, return)
    else return
  else return
else show message; return
```

Net effect: nothing advances or commits unless both the awarded-price check and the new field
validators pass. `SUB_UpdateManagerHelperAfterUserAction` / `SUB_CreateEmail_ApprovedRejected` /
`SUB_UpdatePurchaserHelperAfterUserAction` calls are untouched, just now strictly downstream of a
real validation gate.

## Status: implemented and verified (live in Studio Pro, unsaved)

All three changes below were applied via the Studio Pro MCP server and pass `ped_check_errors`
with no errors. Two scope questions were resolved with Josh mid-implementation:
- Change 3's status filter uses **both** `CorporatePurchasingReview` and `PlantPurchasingReview`
  (not just the former, as first drafted) — a safety margin in case a PP-editable stage keyed to
  `PlantPurchasingReview` exists or gets added later.
- Change 2's validation scope is the **PP's actual per-request selection** (filtering the input
  `$RequestItemList` down to items belonging to each `$IteratorRequest`), not a status filter —
  this was chosen over validating every item on the parent request.

## Change 2 — `SUB_ValidateApprovals_FromPlantPurchaser`: same validators, scoped to selected items

Folder `User/Common/Approve/Reject`, called only from `ACT_CreatePO`. Current shape loops
`$RequestList` (requests derived from the selected items), and for each request retrieves **all**
items on that request via the `RequestItem_Request` association, then runs the old Purchasing
Org/MFG Part#/Description checks with break-on-first-failure.

New shape — same outer loop over `$RequestList`, but:
- Replace the `retrieve $ItemsForIteratorRequest from association` step with a filter of the
  **input** `$RequestItemList` down to the items belonging to `$IteratorRequest` (per Josh's
  scope choice — validate only what the PP actually selected for this PO, not siblings).
- Replace the inline Purchasing-Org/MFG-Part/Description loop with
  `SUB_ValidateRequest_Header` + a `SUB_ValidateRequest_Item` loop, accumulated with `and`,
  exactly like the other 3 callers.
- Keep everything downstream unchanged: `ACT_SaveRequest`, `SUB_UpdateAwardedPriceInRange`,
  the awarded-price-out-of-range message, `$IsValid`/`break` handling, and the final
  `change $PurchaserHelper (_AwardedPriceInRange = $IsValid)`.

```
loop $IteratorRequest in $RequestList
  $ItemsForIteratorRequest = filter($RequestItemList, item.RequestItem_Request = $IteratorRequest)
  $RequestValid = call SUB_ValidateRequest_Header(IteratorRequest, ItemsForIteratorRequest)
  loop ItemsForIteratorRequest → $ItemValid = call SUB_ValidateRequest_Item(...)
                                  $RequestValid = $RequestValid and $ItemValid
  if $RequestValid then
    call ACT_SaveRequest(Request = IteratorRequest)
    $IsRequestValid = call SUB_UpdateAwardedPriceInRange(...)
    if $IsRequestValid then continue else show message; $IsValid = false; break
  else $IsValid = false; break
```

`ACT_CreatePO` itself needs no change — it already does `if $isValid then ... else return;` on this
microflow's result.

## Change 3 — `ACT_SaveRequest_CorpPurchaserView`: filter items by status before validating

Folder `User/Purchaser/CorporatePurchaser/Flows`. Currently validates every item retrieved from
`$Request/RequestItem_Request`, regardless of status. New: filter to the statuses CP/PP can actually
edit via the Save button (confirmed live: both `RequestItem_CorporatePurchaser_View` and
`RequestItem_PlantPurchaser_View` gate their dataview with
`Editable = [Status = CorporatePurchasingReview]`; `PlantPurchasingReview` included per Josh's
choice as a safety margin):

```
retrieve $RequestItemList from Request/RequestItem_Request
$RequestItemList_Editable = filter($RequestItemList, Status = CorporatePurchasingReview or Status = PlantPurchasingReview)
$AllValid = call SUB_ValidateRequest_Header(Request, $RequestItemList_Editable)
loop $RequestItemList_Editable → $AllValid = $AllValid and call SUB_ValidateRequest_Item(...)
if $AllValid then ACT_SaveRequest → SUB_UpdateAwardedPriceInRange → close page → return
else return
```

## Out of scope (explicit)

- `SUB_ValidateRequest_Item`'s MFG Part#/Drawing# nesting inside the Price-present branch — leave as-is.
- Dead-code removal of `SUB_ValidateRequestOnSubmit(_Budgetary)`.
- Wording/message-text fixes, the "items present" message on Save, and the AccountAssignment/other
  items already confirmed clean in the audit.

## Verification

- `ped_check_errors` on all three touched microflows after edit — non-negotiable.
- Structural read-back (`ped_read_document`) on each showing: `ACT_Approve`'s advance/commit block
  now sits inside a validation gate; `SUB_ValidateApprovals_FromPlantPurchaser` calls the two shared
  validators against a per-request filter of the input list; `ACT_SaveRequest_CorpPurchaserView`
  validates only the status-filtered list.
- No app run — this is structure-only verification per the shape of the change (matches how the
  original two commits were verified).
