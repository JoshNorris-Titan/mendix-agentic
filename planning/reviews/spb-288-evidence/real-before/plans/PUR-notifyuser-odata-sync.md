# PUR — NotifyUser not reaching SAP PO (OData side)

## Reported symptom
`SUB_CreateDCPurchaseOrderHeader` sets `NotifyUser` on the `DataConnect.PurchaseOrderItms`
object from `$RequestItem/.../Request/NotifyUserOnReceipt`. When a user has typed a value into
"Notify user on receipt" on the request, it isn't showing up on the SAP/OData side.

## What I confirmed (read-only)

### 1. The create-mapping itself is correct — not the bug
`SUB_CreateDCPurchaseOrderHeader`'s inner loop does:
```
$NewPurchaseOrderItms = create DataConnect.PurchaseOrderItms (
  ...
  NotifyUser = $RequestItem/PurchaseApprovals.RequestItem_Request/PurchaseApprovals.Request/NotifyUserOnReceipt
);
```
This is valid MDL and traverses `RequestItem → Request → NotifyUserOnReceipt` exactly as
intended. `$RequestItem` here comes from `retrieve $RequestItem from
$IteratorPurchaseOrderItem/PurchaseApprovals.PurchaseOrderItem_RequestItem` earlier in the same
loop. So the expression itself isn't where this breaks.

### 2. A genuine latent defect: field-length mismatch (fix regardless)
- `DataConnect.PurchaseOrderItms.NotifyUser` is **`String(40)`**.
- `PurchaseApprovals.Request.NotifyUserOnReceipt` is **`String(200)`**.

Anything the user types beyond 40 characters (easy to hit with a couple of email addresses)
will fail Mendix's max-length validation when `$NewPurchaseOrderItms` is created, which would
abort that PO item's creation with a runtime error. Even if this isn't the exact symptom you're
seeing (no error was mentioned), it's a real risk sitting on this exact path and should be fixed.

**Fix:** widen `DataConnect.PurchaseOrderItms.NotifyUser` to `String(200)` (match
`Request.NotifyUserOnReceipt`), or confirm with SAP what the OData field's real max length is
and truncate deliberately (with a warning) rather than let it error silently mid-loop.

### 3. Association chain that feeds the traversal is sound
- `PurchaseApprovals.PurchaseOrderItem_RequestItem` (Reference, owner Both) is set at creation
  time in `SUB_CreatePurchaseOrderItem`: `PurchaseOrderItem_RequestItem = $RequestItem`, and
  `$RequestItem` is always passed in non-empty from `SUB_PurchaseOrderGrouping` /
  `SUB_PurchaseOrderGrouping_2`.
- `PurchaseApprovals.RequestItem_Request` (Reference, owner Default) is the item's parent
  request, set at RequestItem creation.
- Both are required references set at creation, not later changed — so for POs created through
  the normal grouping flow, this chain should not be empty. I could not find any code path that
  creates a `PurchaseOrderItem` without setting `PurchaseOrderItem_RequestItem` (impact analysis
  on the entity shows exactly one `create` site: `SUB_CreatePurchaseOrderItem`).

### 4. The open question: is `NotifyUserOnReceipt` actually being *saved* on `Request`?
The only place a Requester edits this field in the normal flow is **`MyRequest_View`**
(`User/Requestor/Pages` — the page opened from the Dashboard to fill out/submit a request).
The "Notify user on receipt" textbox (`textBox17`) sits here:
```
dataview dataView1 (DataSource: $RequestHelper) {          -- outer context: RequestHelper
  dataview dataView6 {                                      -- NO DataSource of its own
    ...
    textbox textBox17 (Attribute: NotifyUserOnReceipt, ...) -- and other Request-only fields/
                                                             -- associations (RequestType,
                                                             -- ProjectNameInvoice,
                                                             -- Request_PurchasingOrg, etc.)
  }
}
```
`PurchaseApprovals.RequestHelper` (confirmed via `describe entity`) has **only** `ShowHeader`
and `ShowItems` — no `NotifyUserOnReceipt`. Since `dataView6` has no explicit data source, mxcli
labels its context as inherited from `dataView1` (`RequestHelper`) — but that can't be literally
true for a plain attribute widget, since Studio Pro wouldn't allow binding a non-existent
attribute. In practice this almost certainly means Studio Pro has this widget's "Attribute
(path)" set to traverse the `RequestHelper_Request` association into `Request.NotifyUserOnReceipt`
— mxcli's page-describe rendering doesn't surface that path, only the terminal attribute name, so
I can't fully confirm the exact binding from the CLI alone.

**This is the one piece I need you to eyeball in Studio Pro** (read-only investigation can't
settle it): open `MyRequest_View`, select `textBox17` ("Notify user on receipt"), and check its
**Attribute (path)** property. Two possible outcomes:
- It resolves through `RequestHelper_Request` to `Request.NotifyUserOnReceipt` → binding is fine,
  the bug is elsewhere (see verification steps below).
- It resolves to something else (a different object, a per-item attribute, or it's simply
  broken/unset) → **that's the bug** — rebind it to `Request.NotifyUserOnReceipt` via the
  `RequestHelper_Request` association path.

For what it's worth, if the binding *is* to `$Request`, the save path is fine: `ACT_SaveRequest`
(called from both `SubmitRequestItems_ManagerApproval` and `SubmitRequestItems_Budgetary`)
explicitly does `commit $Request with events` — so a directly-bound attribute change would be
persisted with no extra work needed in the microflow.

## Verification steps (run these against a running app / read-only)

1. **Confirm the widget binding** (Studio Pro, as above) — is `textBox17` really bound through
   `RequestHelper_Request` to `Request.NotifyUserOnReceipt`?
2. **Confirm the value actually lands in the DB** — pick a Request where you typed a notify
   value and submitted it:
   ```
   mxcli oql -p "Purchasing.mpr" --json "select RequestID, NotifyUserOnReceipt from PurchaseApprovals.Request where RequestID = <id>"
   ```
   - If `NotifyUserOnReceipt` is empty here, the bug is in the UI/save path (widget binding).
   - If it's populated here, the bug is downstream (association chain or the PO creation step
     for that specific item — check `PurchaseOrderItem_RequestItem` is actually set for the
     affected `PurchaseOrderItem`).
3. **Confirm the traversal at the PO side**, for the same Request's PO item:
   ```
   mxcli oql -p "Purchasing.mpr" --json "select poi.NotifyUser, poi.\"Request\", poi.RequestItem from DataConnect.PurchaseOrderItms poi where poi.\"Request\" = <RequestID>"
   ```
   Compare `NotifyUser` against the value confirmed in step 2.
4. **Check for a length-validation error in logs** during a PO creation where the notify value
   was >40 characters, to confirm/rule out finding #2.

## Acceptance criteria
- [ ] `DataConnect.PurchaseOrderItms.NotifyUser` widened to `String(200)` (or a deliberate,
      warned truncation is added) — `DESCRIBE ENTITY DataConnect.PurchaseOrderItms` shows the
      new length.
- [ ] `textBox17` on `MyRequest_View` confirmed (or fixed) to bind to
      `Request.NotifyUserOnReceipt` via `RequestHelper_Request`.
- [ ] OQL step 2 above shows a non-empty `NotifyUserOnReceipt` on the `Request` immediately after
      submitting a test request with a notify value typed in.
- [ ] OQL step 3 shows the same value present on the corresponding
      `DataConnect.PurchaseOrderItms.NotifyUser` after running PO creation for that request.

## After you're done
Share the Studio Pro binding you found and the OQL output from steps 2–3 (or paste any runtime
error from step 4) and I'll verify against the acceptance criteria above.
