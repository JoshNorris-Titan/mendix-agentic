# Require MFG Part # or Drawing # on Buy items at submit

## Context
On the Requestor screen, for items on a "Buy" type request (`Request.RequestType = BUY`),
either Manufacturing Part # (`RequestItem.MFGPartNo`) or Drawing # (`RequestItem.DrawingNumber`)
must be filled in before the request can be submitted for approval. This should NOT block
Save — only Submit. Both fields already exist on the entity and on the item form; this is a
validation-only change.

## Findings (live, via Studio Pro MCP)
- `PurchaseApprovals.RequestItem` already has `MFGPartNo` and `DrawingNumber` (string attrs).
- `PurchaseApprovals.Request.RequestType` is the enum (`ENUM_RequestType`: `BUY` / `BUDGETARY` /
  `Pay`) that "buy request type" refers to (header level).
- **Save** (`ACT_SaveRequestItem`) only calls `SUB_RequestItem_Validations` (checks `Quantity`
  only) — confirms Save must stay untouched.
- **Submit** (`SubmitRequestItems_ManagerApproval`) calls `SUB_ValidateRequestOnSubmit`, which
  loops every `RequestItem` (`LoopedActivity`, iterator `IteratorRequestItem`) and runs per-item
  checks (`Plant?`, `Qty?`, `Purchase UOM?`, `Delivery Date?`, `Material Group?`, `Price?`,
  `Price UOM?`, `Description`). Each follows the same pattern: `ExclusiveSplit` (pass/fail
  expression) → on fail: `ChangeVariableAction` sets `RequestValid := false` +
  `ValidationFeedbackAction` (highlights the specific field on the item form) → rejoins the flow.
- Budgetary requests (`RequestType = BUDGETARY`) never reach this per-item loop — they branch off
  at the very start of `SUB_ValidateRequestOnSubmit` into `SUB_ValidateRequestOnSubmit_Budgetary`,
  a separate microflow. So only `SUB_ValidateRequestOnSubmit` needs to change.
- Both `MFGPartNo` ("Manufacturing Part #") and `DrawingNumber` ("Drawing #") already have
  editable widgets on `Snippet_RequestItem` (used by the `RequestItem_View` popup page) — no page
  changes needed.
- Confirmed enum-comparison syntax already used in this microflow:
  `$Request/RequestType = PurchaseApprovals.ENUM_RequestType.Pay`.

## Change
In `PurchaseApprovals.SUB_ValidateRequestOnSubmit`, inside the existing per-item `LoopedActivity`,
add one new check following the exact pattern of the existing ones:

1. New `ExclusiveSplit`, caption `"MFG Part No or Drawing #?"`, condition:
   `$Request/RequestType != PurchaseApprovals.ENUM_RequestType.BUY or $IteratorRequestItem/MFGPartNo != empty or $IteratorRequestItem/DrawingNumber != empty`
2. False branch (Buy item, both fields blank): `ChangeVariableAction` sets `RequestValid :=
   false`, then two `ValidationFeedbackAction`s — one on `RequestItem.MFGPartNo`, one on
   `RequestItem.DrawingNumber` — both with message "Manufacturing Part # or Drawing # is required
   for Buy requests." (highlights both fields, per decision with Josh).
3. Rejoin the existing flow the same way the other checks do.

## Out of scope
- `SUB_ValidateRequestOnSubmit_Budgetary`
- `ACT_SaveRequestItem`, `ACT_SaveRequestItemAndNew`
- Page/widget layout (fields already exist on `Snippet_RequestItem`)

## Acceptance criteria
- `ped_read_document` on `PurchaseApprovals.SUB_ValidateRequestOnSubmit` shows the new split +
  two `ValidationFeedbackAction`s inside the item loop, matching the pattern above.
- `ped_check_errors` returns no errors after the change.
- Structure check (no app run): for a `RequestItem` with `Request.RequestType = BUY` and both
  `MFGPartNo` and `DrawingNumber` empty, the new split's false branch is reachable and sets
  `RequestValid := false`; for `RequestType = BUDGETARY`/`Pay`, or either field filled, the true
  branch is taken.
- Save-path microflows (`ACT_SaveRequestItem`, `ACT_SaveRequestItemAndNew`) remain unmodified —
  verified by re-reading them post-change.
