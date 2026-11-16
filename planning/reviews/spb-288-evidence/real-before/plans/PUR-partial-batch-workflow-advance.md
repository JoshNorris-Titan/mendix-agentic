# PUR — Partial-batch PO creation silently advances workflow tasks

## Reported issue
Dev reviewer testing the validation flow: "I correctly hit a validation error when trying to
forward to fulfillment but then getting this error on the next try - looks like something
progressing on the workflow assignment when it shouldn't", with a screenshot of **"You can't
complete this user task, it's not assigned to you."**

## Root cause

Confirmed against the **live** Studio Pro model (not the stale disk read) in
`PurchaseApprovals.ACT_CreateDCPurchaseOrder` (`User/Purchaser/Plant Purchaser/Flows`).

The microflow loops over `PurchaseOrderHeaderList_NotPosted`, one PO header per iteration:

1. `Doc Type?` and `Inco Terms` exclusive splits each route a failure to a
   `ValidationFeedbackAction` followed by a `BreakEvent`. In Mendix, `validation feedback` only
   attaches a message to a page field — it raises no error — and `break` exits **only the
   loop**, not the microflow. Nothing rolls back.
2. On the success path for a header, the flow retrieves `PurchaseOrderItemList_SAP` and runs a
   nested per-item loop that calls the task-advancing submicroflow (`SUB_AdvanceRequestItem`, no
   output variable — called purely for its side effect). That submicroflow issues
   **`set task outcome`**, which completes the workflow user task **immediately** — a
   workflow-engine action, not part of the microflow's commit/rollback.
3. After the loop — unconditionally, break or no break — the microflow runs the
   `RequestList_Commit` loop (`SUB_SetRequestHeaderStatus`), commits `RequestList_Commit` and
   `RequestItemList_Commit`, refreshes the helper, and shows the result popup.

So in a multi-header batch where the invalid header isn't first, every header before it is fully
processed — SAP PO created, items' workflow tasks completed — before the loop hits the bad
header and breaks. The purchaser sees only a validation message, concludes the action failed,
and retries. The items advanced during the first run no longer have a task assigned to them,
producing "You can't complete this user task, it's not assigned to you." The in-loop validation
also breaks on the *first* bad header, so fixing it can surface a *different* missing field next
try — matching "on the next try" in the report.

## Fix

Mirror the module's existing validate-then-gate convention:
`PurchaseApprovals.SUB_ValidateApprovals_FromPlantPurchaser` (`User/Common/Approve/Reject`) is a
Boolean-returning microflow (`returnValue: $IsValid`) that loops the whole list accumulating
validation feedback without breaking early, and returns the verdict; `ACT_CreatePO` already gates
on it.

1. **New microflow `SUB_ValidateDCPurchaseOrderHeaders`** (`User/Purchaser/Plant Purchaser/Flows`)
   — takes the not-yet-posted header list, returns Boolean `$IsValid` (seeded `true`), loops
   every header checking Document Type / Incoterms with the same expressions and message text as
   the existing in-loop checks, sets `IsValid = false` on failure with no break.
2. **Gate in `ACT_CreateDCPurchaseOrder`** — call the new validator right after
   `PurchaseOrderHeaderList_NotPosted` is built, before `RequestItemList_Commit` /
   `RequestList_Commit` are created and the main loop runs. Split on the result: `false` routes
   straight to the end event (nothing created, nothing advanced, nothing committed); `true`
   continues the existing flow unchanged.
3. **Existing in-loop checks (`Doc Type?` / `Inco Terms` splits, feedback, breaks) are left as-is**
   — additive-only change; removing them would be a radical MCP operation for no benefit.

## Acceptance criteria
1. `SUB_ValidateDCPurchaseOrderHeaders`: `microflowReturnType: DataTypes$BooleanType`,
   `returnValue: "$IsValid"`, loop with two `ValidationFeedbackAction`s, zero `BreakEvent`s.
2. `ACT_CreateDCPurchaseOrder`: new `MicroflowCallAction` + `ExclusiveSplit` on its result, before
   the `RequestList_Commit`/`RequestItemList_Commit` `CreateListAction`s and the main loop.
3. The split's false branch reaches the end event without passing through the main loop, the SAP
   OData create call, the task-advancing call, or either `CommitAction`.
4. Existing `Doc Type?` / `Inco Terms` splits, feedback actions, break events unmodified.
5. `ped_check_errors` reports no errors.

Verification is structural via live MCP reads (control-flow shape change) — no app run required.
Behavioural repro if desired: batch of 2+ headers, a later one missing Incoterms → validation
messages for every offending header, zero POs created, every item's task still assigned.

## Out of scope
- `SUB_AdvanceRequestItem` and the workflow definitions.
- SAP/OData runtime failure handling (return messages, `ACT_Delete_PurchaseOrder_OData`).
- Remediating request items already advanced by this bug in existing environments.
- Popup/helper-refresh behavior that made a retry look necessary.
