# PUR — Manual Test Script: Cancellation Emails (RequestCancelled / RequestItemCancelled)

Covers both fix rounds: item-cancel emails, the new request-cancel emails, template routing,
placeholder rendering, and the `EmailOutput.Name` re-send/dedupe fix. Run this against a
**running** app (mxcli oql needs a live instance).

## Prerequisites (check off before testing)

- [ ] Latest model changes are deployed to the running app (all fixes from both review rounds —
      `NotificationType = RequestCancelled` on the request-cancel create flow, `RequestedBy` set
      on both create/send flows, the dispatcher's `RequestCancelled` case calling
      `SUB_SendEmail_RequestCancelled`, that flow calling `SUB_GetEmailTemplate_RequestCancelled`,
      and `commit $EmailOutput` after the `Name` change in both send flows).
- [ ] `Email_Connector.EmailTemplate` row **`RequestItemCancelled`** exists, bound to entity
      `PurchaseApprovals.EmailOutput`, with tokens mapped.
- [ ] `Email_Connector.EmailTemplate` row **`RequestCancelled`** exists, same binding/tokens.
- [ ] At least one `Email_Connector.EmailAccount` row exists (the generic `SUB_SendEmail` does
      `retrieve $EmailAccount limit 1`, so exactly one being present/correct matters). Point it at
      a dev SMTP catcher (Mailtrap/MailHog/etc.) if you want to eyeball the rendered email, not
      just DB rows.
- [ ] Two test purchaser accounts with distinct, valid `Email` values:
  - `TestCorpPurchaser` — assignable as `RequestItem_CorporatePurchaser` on items that reach
    **CorporatePurchasingReview**.
  - `TestPlantPurchaser` — assignable as `RequestItem_PlantPurchaser` on items that reach
    **PlantPurchasingReview**.
- [ ] A requester test account, e.g. `TestRequester`.
- [ ] App running and reachable by `mxcli oql`.

## Test data setup

1. As `TestRequester`, create **Request 1** with 3 line items, routed so:
   - Items A and B land in **CorporatePurchasingReview**, purchaser = `TestCorpPurchaser`.
   - Item C lands in **PlantPurchasingReview**, purchaser = `TestPlantPurchaser`.
   (Use your normal amount/plant/cost-center combination to route items into those states —
   this is just exercising the existing approval routing, nothing new.)
2. Create **Request 2**, a single item routed to `TestCorpPurchaser`, held in reserve for the
   PO-guard test cases (TC2/TC5).

Record each request's `RequestID` (shown in the UI) — you'll need it in the OQL checks below.

## Test cases

### TC1 — Item cancel, happy path
1. As `TestRequester`, open **Request 1**, cancel **Item A** only (not the whole request).
2. Expected in-app: Item A → `Cancelled`; no warning shown.
3. Verify the queued email row:
   ```
   mxcli oql -p Purchasing.mpr --json "select Name, NotificationType, RequestedBy from PurchaseApprovals.EmailOutput where NotificationType = 'ItemCancelled' order by createdDate desc limit 1"
   ```
   - `Name` = `TestCorpPurchaser`'s FullName (not empty)
   - `RequestedBy` = `TestRequester`'s name (not empty)
4. Let the scheduled send run (or trigger it on demand if you have a shortcut), then:
   ```
   mxcli oql -p Purchasing.mpr --json "select Subject, \"To\", \"Content\" from Email_Connector.EmailMessage order by SentDate desc limit 1"
   ```
   - `Subject` = `Purchase Request Item <Request 1's ID> - Cancelled` — no literal `{%...%}` left.
   - `"To"` = `TestCorpPurchaser`'s email.
   - `"Content"` shows the requestor's and purchaser's names rendered, not blank.

### TC2 — Item cancel blocked by PO status (guard, regression)
1. Progress **Request 2**'s item to `PendingReceipt` or `Completed` (however you normally drive
   an item to that state).
2. Attempt to cancel that item.
3. Expected: warning **"This item has a purchase order and cannot be cancelled."** Status
   unchanged.
4. Verify no new row was created:
   ```
   mxcli oql -p Purchasing.mpr --json "select count(*) as Total from PurchaseApprovals.EmailOutput where NotificationType = 'ItemCancelled'"
   ```
   Count should still be `1` (just TC1's row).

### TC3 — Whole-request cancel, single purchaser across multiple items (dedupe)
1. Create **Request 3**: 2 items, both routed to `TestCorpPurchaser`.
2. As `TestRequester`, cancel the **whole request**.
3. Expected: both items and the request → `Cancelled`; no warning.
4. Verify exactly **one** `RequestCancelled` row for this request (not two):
   ```
   mxcli oql -p Purchasing.mpr --json "select count(*) as Total from PurchaseApprovals.EmailOutput eo join eo/PurchaseApprovals.EmailOutput_Request/PurchaseApprovals.Request r where r.RequestID = <Request 3's ID> and eo.NotificationType = 'RequestCancelled'"
   ```
   Expect `Total = 1`.

### TC4 — Whole-request cancel, two distinct purchasers
1. On **Request 1** (Items A/B → `TestCorpPurchaser`, Item C → `TestPlantPurchaser`), cancel the
   **whole request**.
2. Expected: all remaining items and the request → `Cancelled`.
3. Verify exactly **two** `RequestCancelled` rows for this request:
   ```
   mxcli oql -p Purchasing.mpr --json "select eo.Name from PurchaseApprovals.EmailOutput eo join eo/PurchaseApprovals.EmailOutput_Request/PurchaseApprovals.Request r where r.RequestID = <Request 1's ID> and eo.NotificationType = 'RequestCancelled'"
   ```
   Expect 2 rows — one per purchaser (check before send by `EmailOutput_Account`, or after send by
   `Name`, which will hold each purchaser's `FullName`).
4. After send, confirm 2 `EmailMessage` rows: subjects both
   `Purchase Request <Request 1's ID> - Cancelled`, `"To"` = `TestCorpPurchaser`'s and
   `TestPlantPurchaser`'s emails respectively — **one email each**, not one per item.

### TC5 — Whole-request cancel blocked by PO status (guard, regression)
1. On **Request 2** (already at `PendingReceipt`/`Completed` from TC2), attempt to cancel the
   **whole request**.
2. Expected: warning **"One or more items have a purchase order and cannot be cancelled."**
   Nothing changes.
3. Verify no new rows were created (count from TC2 unchanged).

### TC6 — Placeholder rendering, exact check
Using the emails from TC1 and TC4, inspect `EmailMessage.Subject`/`"Content"` (via the OQL above,
the Email Connector's sent-mail admin page, or your SMTP catcher) and confirm:
- [ ] No literal `{%...%}` tokens remain anywhere in Subject or Content.
- [ ] `{%RequestNumber%}` → the numeric Request ID.
- [ ] `{%Requestor%}` → `TestRequester`'s name.
- [ ] `{%ApproverName%}` → the purchaser's name (`TestCorpPurchaser` / `TestPlantPurchaser`).
- [ ] If used in the body: `{%Urgency%}` / `{%Type%}` render the request's actual values.

### TC7 — Re-send / dedupe regression (the core round-2 fix)
1. Right after TC1's email sends, note the total:
   ```
   mxcli oql -p Purchasing.mpr --json "select count(*) as Total from Email_Connector.EmailMessage"
   ```
2. Trigger the scheduled dispatch a second time (`SUB_SE_SendQueuedEmails` / your usual re-run
   mechanism) **without cancelling anything new**.
3. Re-run the count query.
4. **Expected: the count is unchanged.** If it went up, the fix regressed — check:
   ```
   mxcli oql -p Purchasing.mpr --json "select Name from PurchaseApprovals.EmailOutput where NotificationType = 'ItemCancelled' order by createdDate desc limit 1"
   ```
   `Name` must be non-empty — the dispatcher's `where Name = empty` filter depends on it.

### TC8 — Regression: other notification types unaffected
`SUB_UpdateEmailsBeforeSend` was edited, so sanity-check an unrelated path still works:
1. Submit a new request for approval (triggers `FowardForApproval`/`SubmittedForApproval`).
2. Confirm the approver still gets the normal "Purchase Approval Request" email (subject, line
   items, totals) as before.

## Result summary

| # | Case | Pass/Fail | Notes |
|---|------|-----------|-------|
| TC1 | Item cancel, happy path | | |
| TC2 | Item cancel, PO guard | | |
| TC3 | Request cancel, 1 purchaser (dedupe) | | |
| TC4 | Request cancel, 2 purchasers | | |
| TC5 | Request cancel, PO guard | | |
| TC6 | Placeholder rendering | | |
| TC7 | Re-send/dedupe fix | | |
| TC8 | Regression: approval email | | |

## After you're done
Share which cases passed/failed (or paste the OQL output) and I'll help interpret results or dig
into any failures read-only.
