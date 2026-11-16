# Consolidate Request validation into two shared microflows

## Context

"Is this Request OK to proceed?" is currently answered by three drifted implementations:

- `SUB_ValidateRequestOnSubmit` — full rule set, non-budgetary Submit.
- `SUB_ValidateRequestOnSubmit_Budgetary` — a hand-maintained subset, budgetary Submit. The two
  defensively cross-call each other when the request type doesn't match.
- `ACT_SaveRequest_CorpPurchaserView` — the Save microflow that **both** CP and PP hit from their
  review pages. Has its own inline checks covering only 3 of Submit's ~19 rules.

Two outcomes wanted:

1. **Collapse the duplication into two reusable flows** — one for Request header, one for a single
   RequestItem — each deciding internally what applies based on `RequestType`.
2. **Close the CP/PP coverage gap** — when CP/PP save, they should get the same checks Submit runs.
   Today they don't, and that's a gap rather than a deliberate design.

Everything else preserves current behavior exactly.

> Supersedes an earlier draft of this same plan, which proposed three microflows and described the
> Price gate as a broken dead-end flow. The live-model reading below contradicts that second point
> — see *Must verify first*.

## Prerequisite — MCP is not reachable for this project

`.mcp.json` points at `localhost:7783`; nothing is listening there. Port **7782 is serving a
different app** (`Main` / `Core` / `Titan_Theme` — Titan Time), which is exactly the wrong-instance
case CLAUDE.md warns about. **Do not author against 7782.**

Before any write: open `Purchasing.mpr` in Studio Pro, enable Preferences → AI → MCP Server, then
confirm with `list_modules` that `PurchaseApprovals`, `DataConnect`, `SAPODataConnector` are present.
If it binds a port other than 7783, update `.mcp.json` to match.

## Must verify first (live, before rebuilding)

All structure below was read from the **last-saved disk state** via `mxcli`, since MCP was down.
One point is contested and changes the design if it goes the other way:

- **The Price gate's false branch.** Disk read: it sets the error, emits
  `'Price is required.'`, and merges back — the loop continues to the next item, and only the four
  nested checks are skipped for that item. An earlier draft of this plan claimed it is a dead-end
  with no outgoing flow that silently breaks iteration. Re-read `SUB_ValidateRequestOnSubmit` live
  with `ped_read_document` and confirm the merge exists. If it really is a dead end, that's a bug to
  fix in the rebuild rather than behavior to preserve, and it needs a decision before proceeding.

## Design — two new microflows

Signatures follow the existing precedent (object params, Boolean return, no role grants).
Folder: load the `folder-structure` skill at execution time; these are now cross-role, so
`Global/Flows` is the likely home rather than `User/Requestor/Flows`.

### `SUB_ValidateRequest_Header($Request, $RequestItemList) : Boolean`

```
$RequestValid = true ; $ValidationMessage = empty
ProductLine is not empty?  ($RequestItemList != empty)
├─ FALSE → set false + $ValidationMessage = 'You cannot submit your request without adding product(s)'
│          + show message '{1}' type Error objects [$ValidationMessage] + return false
└─ TRUE
   ├─ Request Type?              $Request/RequestType != empty        → 'Request Type is required.'
   └─ Is Budgetary Request?      $Request/RequestType = ENUM_RequestType.BUDGETARY
      ├─ TRUE  → (no further header checks — matches budgetary Submit today)
      └─ FALSE
         ├─ Purchasing Org?          → 'Purchasing Org is required.'
         ├─ Pay Type? ──► Invoice?   → 'Invoice is required.'
         ├─ Account Assignment? (enum split K / F / W / empty)
         │     K → Cost Center?      → 'Cost Center is required for Cost Center Account Assignments.'
         │     F → Order Number?     → 'Order Number is required for PM Order Account Assignments.'
         │     W → Profit Center?    → 'Profit Center is required for AFE Account Assignments.'
         │     empty →               → 'Account Assignment is required.'
         ├─ GLAccount?               → 'GL Account is required for All Account Assignments.'
         └─ Fixed Vendor? ──► Fixed Vendor Justification?
                                     → 'Fixed Vendor Justification is required.'
return $RequestValid
```

### `SUB_ValidateRequest_Item($Request, $RequestItem) : Boolean`

`$Request` is needed for `RequestType` — today's MFG-Part rule reads the **header's** type, not the
item's, and that is preserved.

```
$ItemValid = true
├─ Plant?         → 'Plant is required.'
├─ Qty?           → 'Quantity is required.'      (Quantity != 0 and != empty)
├─ Purchase UOM?  → 'UOM is required.'
└─ Is Budgetary Request?   $Request/RequestType = ENUM_RequestType.BUDGETARY
   ├─ TRUE  →  Material Group? → Delivery Date? → Description?      (budgetary order, ungated)
   └─ FALSE →  Price?
                ├─ FALSE → 'Price is required.'   (merges back; nested checks skipped for this item)
                └─ TRUE
                   ├─ Price UOM? → else CHANGE RequestItem_PricingUnitOfMeasures
                   │                    = RequestItem_PurchaseUnitOfMeasure   [mutation, not a check]
                   ├─ Material Group? → 'Material Group is required.'
                   ├─ Description     → 'Description is required.'
                   ├─ Delivery Date?  → 'Delivery Date is required.'
                   └─ MFG Part No or Drawing #?
                        → 'Manufacturing Part # or Drawing # is required for Buy requests.'
return $ItemValid
```

Preserved deliberately, per decisions taken:

- **The nested Price gate stays.** Accepted consequence: on the CP/PP Save path, Description and
  MFG Part# — which are ungated there today — become price-gated, so they stop running when an
  item's Price is empty. This is the one place the refactor *reduces* CP/PP coverage; everything
  else increases it.
- **The Price-UOM default mutation stays inside the gate.** It is a data write living in a
  validator; relocating it is out of scope. It will now also fire on CP/PP Save.
- **Per-branch check ordering is preserved** (budgetary: Material Group → Delivery Date →
  Description; non-budgetary: Material Group → Description → Delivery Date), because it determines
  the order feedback appears.
- Expression polarity is normalized (`not(X != empty)` vs `X != empty` are used inconsistently
  across the two current validators); semantics are identical.

## Caller changes — 3 microflows

All three adopt the same shape: validate header, then loop items **accumulating** with `and` (never
short-circuiting — every item must be visited so all errors surface at once).

**1. `SubmitRequestItems_ManagerApproval`** — replace the single
`SUB_ValidateRequestOnSubmit(Request, RequestItemList_ReadyForReview)` call with:

```
$RequestValidation = call SUB_ValidateRequest_Header($Request, $RequestItemList_ReadyForReview)
loop $IteratorRequestItem in $RequestItemList_ReadyForReview
    $ItemValid = call SUB_ValidateRequest_Item($Request, $IteratorRequestItem)
    $RequestValidation = $RequestValidation and $ItemValid
```

Keep the output variable name `$RequestValidation` so the existing `Request Valid?` decision and
everything downstream (due dates, `SUB_AdvanceRequestItem`, save, email, `show page Dashboard`) is
untouched. The budgetary reroute guard at the top stays — that's submit routing, not validation.

**2. `SubmitRequestItems_Budgetary`** — identical change, replacing
`SUB_ValidateRequestOnSubmit_Budgetary`. Its lack of a submitted-for-approval email is unrelated and
stays as-is.

**3. `ACT_SaveRequest_CorpPurchaserView`** — remove the inline `Purchasing Org?` check, the
`$ItemCheckValid` variable, the item loop with its two checks and `break`s, and the
`Item Check Valid?` split. Replace with:

```
retrieve $RequestItemList from $Request/RequestItem_Request      (existing step, moved earlier)
$AllValid = call SUB_ValidateRequest_Header($Request, $RequestItemList)
loop $IteratorRequestItem in $RequestItemList
    $AllValid = $AllValid and call SUB_ValidateRequest_Item($Request, $IteratorRequestItem)
Valid?
├─ FALSE → return;                    (unchanged — nothing saved, form stays open)
└─ TRUE  → ACT_SaveRequest → SUB_UpdateAwardedPriceInRange → close page → return;   (untouched)
```

Item scope stays **all items on the Request**, matching today. Note Submit's
`Draft/ReturnedToRequestor/Rejected` filter deliberately is *not* reused here — at CP/PP stage items
are in `CorporatePurchasingReview`, so that filter would validate nothing.

**Retire** `SUB_ValidateRequestOnSubmit` and `SUB_ValidateRequestOnSubmit_Budgetary` once nothing
references them. Their mutual reroute guards disappear with them — a single type-aware validator
makes them unnecessary.

## Deliberate behavior changes on the CP/PP Save path

This is the requested functional change, worth stating plainly:

- **Gains** Request Type, Invoice (Pay), the Account Assignment cascade, GL Account, Fixed Vendor
  Justification, Plant, Quantity, Purchase UOM, Price, Material Group, Delivery Date, and the
  empty-item-list popup.
- **Keeps** Purchasing Org, Description, MFG Part# (the latter two now price-gated — see above).
- **Reports all errors at once** instead of stopping at the first bad item.
- **Now runs the Price-UOM auto-default** as a side effect of saving.

## Out of scope

- `ACT_SaveRequest` — must stay validation-free; 12 callers depend on it as a pure commit.
- `ACT_SaveRequestItem` / `SUB_RequestItem_Validations` — the Requestor's single-item popup save.
  (Separately noted: `ACT_SaveRequestItemAndNew` ignores the validation result and opens a new item
  even when the current one fails. Real bug, not this ticket.)
- `SUB_ValidateApprovals_FromPlantPurchaser` and `SUB_ValidateApproval` — the Approve / Create-PO
  gates. They duplicate Purchasing Org, Description and MFG Part#, and duplicate the awarded-price
  tolerance block between themselves, but they run on Approve rather than Save and use
  break-on-first-error plus popup messaging. Folding them in would change PO-time behavior
  substantially. Worth a follow-up ticket.
- `SUB_UpdateAwardedPriceInRange` and awarded-price tolerance logic.
- All page and widget changes — no UI fields added or removed.

## Acceptance criteria

- `ped_find_document` for `Microflows$Microflow` in `PurchaseApprovals` shows
  `SUB_ValidateRequest_Header` and `SUB_ValidateRequest_Item`, and no longer shows
  `SUB_ValidateRequestOnSubmit` or `SUB_ValidateRequestOnSubmit_Budgetary`.
- `ped_read_document` on `SUB_ValidateRequest_Header` shows the empty-list popup branch, the two
  always-on checks, and the remaining seven header checks inside the `RequestType = BUDGETARY` false
  branch, with the message strings exactly as quoted above.
- `ped_read_document` on `SUB_ValidateRequest_Item` shows Plant / Qty / Purchase UOM unconditional,
  the budgetary branch with Material Group → Delivery Date → Description, and the non-budgetary
  branch with the Price gate wrapping Price-UOM default → Material Group → Description → Delivery
  Date → MFG Part#.
- `ped_read_document` on both submit microflows shows the header call plus an accumulating item
  loop, `$RequestValidation` still the variable feeding the unchanged `Request Valid?` decision.
- `ped_read_document` on `ACT_SaveRequest_CorpPurchaserView` shows the old inline block gone, the
  two new calls present, and `ACT_SaveRequest` / `SUB_UpdateAwardedPriceInRange` / `close page`
  untouched on the true path.
- `ped_check_errors` returns no errors.
- Structural trace: for `RequestType = BUDGETARY`, the seven pay/buy header checks and the whole
  Price branch are unreachable — matching budgetary Submit today.
- Structural trace: `ACT_SaveRequest_CorpPurchaserView` → header/item validators reaches GL Account
  and Account Assignment, which it could not reach before.

## Verification beyond structure

Structure-only checks cover the refactor. For the CP/PP behavior change, before rollout run an OQL
count of in-flight Requests sitting at CP/PP stage that are missing a newly-enforced field
(`Request_GLAccount`, `AccountAssignment`, `Request_CostCenter`/`Request_ProfitCenter`) — those
users will be blocked on their next Save until they fill them in. If the count is non-trivial, that
is a rollout conversation, not a code problem.

Requires a running app: ask for **F5**, then
`mxcli oql --direct --host localhost --port <admin-port> --token <pass> --json "…"`.

## Risks

- Disk reads are stale; re-confirm the caller lists live via `ped_read_document` before deleting the
  two old microflows.
- `ACT_SaveRequest_CorpPurchaserView` has no microflow callers — it is wired directly from the Save
  buttons on both review pages. `mxcli` cannot trace page→microflow bindings, so eyeball both pages
  in Studio Pro after the change.
- Both submit flows call `ACT_SaveRequest` **before** validating and do a bare `return;` on failure
  with no rollback. Pre-existing and unchanged, but it means a failed submit still leaves committed
  data.
