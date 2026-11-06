# PUR — "Notify user on receipt" not reaching SAP (Purchase Order path)

**Status:** root cause found (read-only investigation). One-line fix for Josh in Studio Pro.
**Symptom:** the notify-on-receipt flag a user types on a request is not set on the SAP
(OData) side of the created Purchase Order.

---

## Root cause (confirmed)

`DataConnect.SUB_CreateSAPPurchaseOrderItm` is the **only** microflow that creates the
SAP-side item object `ZMX_PURCHASING_SRV.PurchaseOrderItm`. Its create-object activity maps
~23 attributes from the DataConnect item to the SAP item — **but `NotifyUser` is not one of
them.** So the value is silently dropped at the DataConnect→SAP hop, no matter what the request
UI or the consuming app set upstream.

Evidence — the actual create statement (abridged), from `describe microflow`:

```
$NewPurchaseOrderItem = create ZMX_PURCHASING_SRV.PurchaseOrderItm (
    to_POItm_PurchaseOrderHdr_PurchaseOrderItm = $SAPPurchaseOrder,
    PurchaseOrderNo = ..., POItem = ..., Plant = ..., StorageLocation = ...,
    MaterialGroup = ..., Material = ..., Quantity = ..., Unit = ..., NetPrice = ...,
    PriceUnit = ..., OverDelivTolerance = ..., UnlimitedTolerance = ...,
    UnderDelivTolerance = ..., DelivComplete = ..., AccountAssignmentCat = ...,
    GoodsReceiptIndicator = ..., InvoiceReceiptIndicator = ..., TaxCode = ...,
    GLAccount = ..., CostCenter = ..., ProfitCenter = ..., OrderNo = ..., ShortText = ...);
    -- NO NotifyUser
```

This microflow **is on the live push chain**:
`SUB_CreateSAPPurchaseOrder` → creates SAP header → calls `SUB_CreateSAPPurchaseOrderItm`
(items) → `SUB_CallSAP_CreatePurchaseOrder` (POST to SAP). So the omission takes effect on
every PO create.

Both sides of the mapping exist and have the **same type/length**, so it is a pure omission,
not a truncation:
- `DataConnect.PurchaseOrderItm.NotifyUser` — String(40)
- `ZMX_PURCHASING_SRV.PurchaseOrderItm.NotifyUser` — String(40)

---

## The fix (Josh, in Studio Pro)

In **`DataConnect.SUB_CreateSAPPurchaseOrderItm`**, open the **Create `ZMX_PURCHASING_SRV.PurchaseOrderItm`**
activity (inside the `loop $IteratorPurchaseOrderItem` loop) and add one member assignment:

```
NotifyUser = $IteratorPurchaseOrderItem/NotifyUser
```

(`$IteratorPurchaseOrderItem` is the `DataConnect.PurchaseOrderItm` being copied to SAP, so the
source attribute is `DataConnect.PurchaseOrderItm.NotifyUser`.)

That is the entire fix for the DataConnect→SAP leak.

---

## IMPORTANT — verify the upstream hop is real before shipping

The attribute `DataConnect.PurchaseOrderItm.NotifyUser` is **never written anywhere inside the
DataConnect model** — no create and no change activity in DataConnect sets it (verified). It is
therefore populated (if at all) by the **consuming Purchasing/"opps" app** that embeds
DataConnect as a shared module — that app is where the `Request` / `RequestItem` entities and
the `SUB_CreateDCPurchaseOrderHeader`-style flow live (neither exists in this DataConnect model).

So there are **two hops** and NotifyUser can be lost at either:

| Hop | Where | Sets/maps NotifyUser? |
|-----|-------|-----------------------|
| 1. request → DataConnect PO item | Purchasing/opps app (not in this repo) | must set `DataConnect.PurchaseOrderItm.NotifyUser` from `RequestItem/Request/NotifyUserOnReceipt` |
| 2. DataConnect PO item → SAP item | `SUB_CreateSAPPurchaseOrderItm` (this repo) | **missing — the fix above** |

Before assuming hop 2 is the only problem, confirm hop 1 is actually landing the value in the
DB. With the app running:

```
mxcli oql --json "SELECT PurchaseOrderNo, POItem, NotifyUser FROM DataConnect.PurchaseOrderItm
                   WHERE NotifyUser != '' LIMIT 20"
```

- **Rows returned** → hop 1 works; the fix above completes the chain.
- **No rows** → hop 1 is also broken (the opps app is not copying
  `Request/NotifyUserOnReceipt` onto the DataConnect PO item). Fixing `SUB_CreateSAPPurchaseOrderItm`
  alone will not help until the opps-side create sets `NotifyUser`.

---

## Acceptance criteria

1. `describe microflow DataConnect.SUB_CreateSAPPurchaseOrderItm` shows `NotifyUser =
   $IteratorPurchaseOrderItem/NotifyUser` inside the create of `ZMX_PURCHASING_SRV.PurchaseOrderItm`.
2. Create a PO from a request that has "notify on receipt" filled in; the outbound SAP payload
   (or SAP itself) shows the item's `NotifyUser` populated.
3. OQL on `DataConnect.PurchaseOrderItm` (above) returns the typed value — proves hop 1.

---

## Notes / corrections to the earlier investigation

- There is **no `Request` entity with a `String(200)` `NotifyUserOnReceipt`** in this
  DataConnect model, and **no microflow named `SUB_CreateDCPurchaseOrderHeader`** here — those
  live in the consuming opps app. The earlier "String(40) vs String(200) truncation" theory
  does **not** apply to this repo; on the DataConnect→SAP hop both sides are String(40).
- The earlier session focused on the request-edit page binding and concluded "the mapping is
  correct." The real defect is one hop later: the DataConnect→SAP item mapping omits the field
  entirely. The page binding is worth a glance only as part of verifying hop 1.
- Unrelated: the **RFP → SAP `MNP`** path (`SUB_CreateSAPRFP` / `SUB_UpdateSAPRFP`) *does*
  correctly map its own `NotifyUseronReceipt` (String 50 → String 50). Don't confuse that field
  (`RFP.NotifyUseronReceipt`) with the PO-item field (`PurchaseOrderItm.NotifyUser`) — different
  entity, different attribute, different spelling.
