# PUR — Audit: attributes dropped on the DataConnect → SAP (outbound) hop

Read-only audit, prompted by the `NotifyUser` bug. Method: for every DataConnect→SAP
create-mapping microflow, diff the members actually assigned in the create activity against
the attributes that exist **on both** the DataConnect entity and the SAP entity. Anything on
both sides but unmapped is a candidate silent drop.

**Status of the original bug:** FIXED and verified — `SUB_CreateSAPPurchaseOrderItm` now shows
`NotifyUser = $IteratorPurchaseOrderItem/NotifyUser`.

---

## The structural reason this keeps happening

- **Inbound (SAP → DataConnect)** — `SUB_CreateChange*` flows use the
  `CommunityCommons.Clone` Java action. Everything copies automatically. **Cannot drop fields.**
- **Outbound (DataConnect → SAP)** — `SUB_CreateSAP*` flows hand-write an explicit member list
  in the create activity. **Every added attribute must be remembered here, or it is silently
  dropped.** No compiler error, no runtime error — the field just never reaches SAP.

`NotifyUser` was one instance. There are more. Any new attribute added to a DataConnect entity
that must reach SAP needs a matching line in the outbound builder.

Live write paths to SAP (only these four matter):
`SUB_CallSAP_CreatePurchaseOrder` (+`_2`), `SUB_CallSAP_CreateMaterial`,
`SUB_CallSAP_CreateSalesOrder`, `SUB_CallSAP_CreateOrUpdateRFP`.

---

## Tier 1 — Confirmed gap, same shape as NotifyUser. Fix.

### `PaymentTerms` missing on the PO header

`DataConnect.SUB_CreateSAPPurchaseOrder` maps 12 members onto
`ZMX_PURCHASING_SRV.PurchaseOrderHdr`. `PaymentTerms` is not one of them, though it exists
identically on both sides (`String(4)`).

Why this is almost certainly a real bug, not an intentional omission:
- Its sibling terms fields **`Incoterms1` and `Incoterms2` are mapped** in the same create.
- `SUB_CreateSAPSalesOrder` **does** map `PaymentTerms = $SalesOrder/PaymentTerms` on its header.
- The PO outbound builder is on the live opps-facing path
  (`SUB_CreateSAPPurchaseOrder_ODataService` → `SUB_CallSAP_CreatePurchaseOrder`).

**Fix (Studio Pro):** open `DataConnect.SUB_CreateSAPPurchaseOrder`, double-click the
**Create `ZMX_PURCHASING_SRV.PurchaseOrderHdr`** activity, add member:

```
PaymentTerms = $PurchaseOrder/PaymentTerms
```

**Acceptance:** `describe microflow DataConnect.SUB_CreateSAPPurchaseOrder` shows
`PaymentTerms = $PurchaseOrder/PaymentTerms` in the create; a PO created with payment terms set
shows them on the SAP document.

---

## Tier 2 — Live path, plainly business data. Review with SAP.

These are on real write paths and are not status/computed fields. Each needs a yes/no from
someone who knows whether SAP accepts them on create.

**`SUB_CreateSAPMaterial` → `ZMX_MASTERDATA_SRV.Material`** (8 mapped)
`GrossWeight`, `NetWeight`, `WeightUOM`, `OrderUOM`, `ProductHierarchy`, `PurchasingValueKey`

**`SUB_CreateSAPMaterialPlant` → `ZMX_MASTERDATA_SRV.MatPlant`** (10 mapped)
`MRPController`, `ReorderPoint`, `SafetyStock`, `MaxStock`, `ProcurementType`,
`SpecProcurementType`, `StandardPricePP`

Note: both are reached only via `ACT_CreateSAPMaterial_IntegrationView`, which looks like an
internal/admin view rather than the opps-facing OData service. Confirm blast radius before
prioritising.

---

## Tier 3 — Large gaps on the SalesOrder path. Needs a decision.

The SalesOrder outbound builders drop a lot. Reached via
`ACT_CreateSAPSalesOrder_IntegrationView` only.

**`SUB_CreateSAPSalesOrderItemSchedLn`** (34 mapped, 21 unmapped) — the worst offender.
Business data unmapped includes `DeliveryDate`, `RequiredQty`, `SalesUOM`, `BaseUOM`,
`MovementType`, `RequirementType`, `TransPlanningDt`, `LoadingDt`, `GoodsIssueDt`,
`MatAvailDt`, `ArrivalTime`, `DeliveryRelevant`, `AutoConfirmAvail`.

⚠️ It also drops four **custom Z-fields**: `Zzpriority`, `Zzrpwadat`, `Zzstedatu`, `Zzstmbdat`.
Someone deliberately added these to *both* the DataConnect and SAP entities and then never
wrote the outbound mapping. That is a strong "forgot to map" signal — custom fields exist
precisely because someone needs them in SAP.

**`SUB_CreateSAPSalesOrderItem`** (13 mapped) — `ProfitCenter`, `BaseUOM`, `TargetQtyUOM`,
`BillingRelevant`, `Numerator`, `Denominator`, `ConversionFactor1`, `ConversionFactor2`

**`SUB_CreateSAPSalesOrderHeader`** (14 mapped) — `DocumentCurrency`, `ControllingArea`,
`ProposedBillingType`, `DocumentDt`, `BillingDt`, `DocumentObject`

`DeliveryDate` and `DocumentCurrency` in particular look wrong to omit on a create.

---

## Excluded as false positives (verified, no action)

The raw diff surfaced ~90 more unmapped attributes that are correctly omitted:

| Category | Examples | Why it's fine |
|---|---|---|
| `ReturnMessage` entity (5 flows) | `Message`, `LogNo`, `MessageV1-4`, `Number`, `Row`, `System` | Response container — SAP populates it on the way back. Only the association is set outbound. |
| OData query helpers / metadata | `MatFilter`, `PlantFilter`, `ValAreaFilter`, `ChgDateFilter`, `odata_ChangedDate` | Not payload; used to build OData `$filter`. |
| SAP-computed status | `POItemStatus`, `OverallStatus`, `DeliveryStatus`, `OverallDeliveryStatus`, `RejectionStatus`, `ConfirmedFlag`, `IncomplStatus*` | SAP derives these; sending them is meaningless. |
| SAP-computed values | `NetValue`, `ConfirmedQty`, `CorrectedQty`, `TotalStock`, `TotalValue` | Calculated by SAP. |
| Audit fields | `CreatedAt`, `CreatedOn`, `ChangedOn` | SAP-owned. (`CreatedBy` *is* mapped where relevant.) |
| Keys SAP assigns | `OrderNumber` on Sales child entities | SAP assigns on create; children link by association. |
| Deferred nav placeholders | `to_*Deferred` | OData link placeholders, not data. |

---

## Recommendation to stop the recurrence

The outbound builders are the only place fields can vanish, and nothing guards them. Consider a
standing check: after adding any attribute to a DataConnect entity that mirrors a SAP entity,
diff the outbound builder's member list against the shared attribute set. The audit script used
here does exactly that and can be re-run cheaply — it re-derived the `NotifyUser` gap from
scratch as a self-test.
