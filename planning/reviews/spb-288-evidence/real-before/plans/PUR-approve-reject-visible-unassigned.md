# PUR — Hide Approve/Reject when not assigned, on all three detail-view popups

**Ticket:** none given — reported directly by Josh 2026-08-04.

## Context
Josh (a manager) reported that opening the detail popup for a request he is **not** assigned to
still shows the Approve/Reject buttons. Investigation (via live Studio Pro MCP reads, cross-checked
against the last-saved disk state with mxcli) found:

- `PurchaseApprovals.RequestItem_Manager_View`'s Approve/Reject `ActionButton`s had **no
  `conditionalVisibilitySettings` at all** — they rendered unconditionally. The reachable,
  unfiltered routes are the Manager Workbench's **"My Organization Tasks"** and **"Unassigned
  tasks"** tabs (as opposed to "My open tasks", which is correctly scoped by workflow-task
  assignment).
- The **same gap existed on two sibling popups**: `RequestItem_CorporatePurchaser_View`
  ("Return to Requestor" / "Forward for Fulfillment") and `RequestItem_PlantPurchaser_View`
  ("Return to Requestor" / "Create PO"). Same root cause, same missing property. Josh confirmed
  fixing all three in one pass.
- The gap wasn't only cosmetic. `ACT_ApproveFromDetailView`, `ACT_StartRejectFromDetailView`, and
  `ACT_ApproveFromDetailView_PP` — the microflows behind all six buttons — were gated only by
  `allowedModuleRoles` (Approver/CorporatePurchaser/PlantPurchaser membership), with no
  instance-level check that the current user is the request's actual assigned approver. Josh
  confirmed both the visibility fix and a matching microflow guard should go in together — viewing
  the popup itself was fine for anyone with page access; only the action buttons needed gating.
- The codebase already had a working, in-place precedent for exactly this check — it just had
  never been applied to these buttons. `PurchaseApprovals.Snippet_ManagerWorkbench_RequestItems`
  (the row-header bulk approve/reject bar, live on the same workbench) is guarded with:
  ```
  Visible: [$Request/PurchaseApprovals.Request_Account__FirstApprover = $Account]
  ```
  and the Corporate/Plant Purchaser workbenches use the equivalent per-role fields for their own
  "Assign to me"/"Unassign me" toggles.

## Assignment model
Assignment is Request-level (not RequestItem-level), one field per role, all `Reference` to
`Administration.Account`:

| Role | Field | Set by |
|---|---|---|
| Manager (Approver) | `PurchaseApprovals.Request_Account__FirstApprover` | `ACT_AssignToMe_Manager` |
| Corporate Purchaser | `PurchaseApprovals.Request_Reviewer` | `AssignToMe_RequestItems_PurchaseTaskInbox` |
| Plant Purchaser | `PurchaseApprovals.Request_PlantPurchaser` | `AssignToMe_RequestItems_PurchaseTaskInbox` |

All three popup pages receive `$Request` and `$Account` as required page parameters, and `$Account`
is the current logged-in user's account in every case (traced through
`SUB_Account_GrabCurrentAccount`).

## What was implemented

### Part 1 — Visibility (6 buttons across 3 pages)
Added `conditionalVisibilitySettings` directly on each Approve/Reject-type `Pages$ActionButton`
(not the "Save" button on CP/PP), via `pg_patch_page`:

| Page | Buttons | Expression |
|---|---|---|
| `RequestItem_Manager_View` | Reject, Approve | `$Request/PurchaseApprovals.Request_Account__FirstApprover = $Account` |
| `RequestItem_CorporatePurchaser_View` | Return to Requestor, Forward for Fulfillment | `$Request/PurchaseApprovals.Request_Reviewer = $Account` |
| `RequestItem_PlantPurchaser_View` | Return to Requestor, Create PO | `$Request/PurchaseApprovals.Request_PlantPurchaser = $Account` |

### Part 2 — Microflow guard (3 microflows, shared across the 6 buttons)
`ACT_ApproveFromDetailView` and `ACT_StartRejectFromDetailView` are shared across Manager/CP/PP
buttons; only PP's "Create PO" has its own microflow (`ACT_ApproveFromDetailView_PP`). Added, as
new activities right after each Start event (existing activities untouched downstream):

1. Call `SUB_Account_GrabCurrentAccount` → `$CurrentAccount`.
2. Exclusive split "Assigned to me?", branching on **`$RequestItem/Status`** (the item's actual
   current status, not any caller-supplied enum parameter — sidesteps a pre-existing mismatch
   where the Plant Purchaser popup's Reject button passes `CorporatePurchasingReview` instead of
   `PlantPurchasingReview`) to pick the right `Request_*` field to compare against
   `$CurrentAccount`.
3. **true** (assigned) → continues into the microflow's existing logic, unchanged.
4. **false** (not assigned) → Show Message (Error) "You are not the assigned
   approver/purchaser for this request." → new End event, aborting before any state change.

Administrators were not special-cased: `PurchaseApprovals.Administrator` is not in
`allowedModuleRoles` for any of the three microflows, and the pages are only granted to
`PurchaseApprovals.Approver`, so no bypass was needed.

## Out of scope
- The CP/PP "Save" button's visibility/access.
- The pre-existing `ENUM_RequestItemStatus` mismatch on the Plant Purchaser popup's Reject button
  (worth its own ticket — the new guard is designed to be unaffected by it, since it checks
  `RequestItem.Status` directly).
- `Task_Manager` (the "Task - Approver" page reached from "My open tasks") — scoped by an actual
  assigned `WorkflowUserTask`, not by these popups.
- Any change to `allowedModuleRoles` or page security grants.

## Verification performed
- `pg_read_page` on all 3 pages confirms `conditionalVisibilitySettings` present on exactly the 2
  intended buttons per page (not "Save"), with the expressions above, verbatim.
- `ped_read_document` on all 3 microflows confirms the new guard activities and the
  `expressionSplitCondition` text, verbatim, wired Start → grab-account → split →
  [true → existing first activity] / [false → show message → new end event].
- `ped_check_errors` across all 6 changed documents: **No errors found.**

### Note for next session / implementer
The MCP `ped_update_document` tool applies multiple same-path `add` operations in **reverse** of
the order they're listed (confirmed empirically here — costly to discover, cheap to avoid next
time). When adding several new objects or flows to the same array in one call, either account for
the reversal when writing `$id()` references to freshly-added siblings, or add them one at a time
and re-read actual positions before wiring dependent flows.

## Still to do (manual, by Josh)
- Press F5, log in as a manager not assigned to a given request, confirm Approve/Reject are hidden
  on "My Organization Tasks"/"Unassigned tasks", and reappear after "Assign to me".
- Confirm the currently-assigned approver/purchaser can still approve/reject/create-PO normally on
  all three popups (regression check).
- `/code-review` on the changed elements.
- This is **live in Studio Pro, unsaved** — review, save, and commit from Studio Pro per project
  convention.
