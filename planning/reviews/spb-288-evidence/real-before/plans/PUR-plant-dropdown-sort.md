# PUR — Plant dropdown not sorted on User Preferences page

## Issue
Users report that the "Plants" dropdown on the User Preferences page is not sorted.

## Root cause
Three combobox widgets bind to `PurchaseApprovals.Plant` via a plain `database from` data
source with **no `sort by` clause**, so options render in whatever order the database
returns them (effectively unordered / creation order) instead of alphabetically by plant
number:

| Page | Widget | Attribute | Current DataSource |
|---|---|---|---|
| `PurchaseApprovals.UserPreferences` | `comboBox11` ("My Plants") | `UserPreferences_AssignedPlants` | `database from PurchaseApprovals.Plant` |
| `PurchaseApprovals.UserPreferences` | `comboBox8` ("Plants") | `UserPreferences_DefaultPlants` | `database from PurchaseApprovals.Plant` |
| `PurchaseApprovals.UserPreferences_NewEdit` | `comboBox8` ("Plants") | `UserPreferences_DefaultPlants` | `database from PurchaseApprovals.Plant, CaptionAttribute: PlantNo` |

`PurchaseApprovals.UserPreferences` is the page granted to all five roles (Requester,
Approver, CorporatePurchaser, PlantPurchaser, Administrator) — this is the page users
actually see, so both plant comboboxes on it are the ones to fix.
`UserPreferences_NewEdit` is Administrator-only but has the same bug and should be fixed
for consistency.

**Precedent for the correct sort order already exists in this app**: the "Show All" plants
datagrid on `PurchaseApprovals.PlantSelectionFromPreferences_View` (the popup opened by the
"Plants" action button) already does:
```
DataSource: database from PurchaseApprovals.Plant sort by PlantNo asc
```
So the fix is to bring the two preferences comboboxes in line with that existing convention.

## The fix (Studio Pro steps for Josh)
For each of the three comboboxes below, open its data source properties and add a **Sort**
entry: `PlantNo` ascending.

1. **Page `UserPreferences`** (folder `User/UserPreferences`)
   - `comboBox11` ("My Plants", attribute `UserPreferences_AssignedPlants`) — data source
     `PurchaseApprovals.Plant` → add Sort: `PlantNo` ascending.
   - `comboBox8` ("Plants", attribute `UserPreferences_DefaultPlants`) — data source
     `PurchaseApprovals.Plant` → add Sort: `PlantNo` ascending.
2. **Page `UserPreferences_NewEdit`** (folder `Administration/Pages`)
   - `comboBox8` ("Plants", attribute `UserPreferences_DefaultPlants`) — data source
     `PurchaseApprovals.Plant` → add Sort: `PlantNo` ascending.

Equivalent MDL (for reference only — do this in Studio Pro, not via `mxcli exec`):
```
combobox comboBox11 (
  Attribute: UserPreferences_AssignedPlants,
  DataSource: database from PurchaseApprovals.Plant sort by PlantNo asc,
  Class: 'input-dropdown'
)

combobox comboBox8 (
  Attribute: UserPreferences_DefaultPlants,
  DataSource: database from PurchaseApprovals.Plant sort by PlantNo asc,
  Class: 'input-dropdown'
)
```
(On `UserPreferences_NewEdit`, keep the existing `CaptionAttribute: PlantNo` alongside the
new sort.)

### Optional — same issue elsewhere on these pages
Every other combobox on both pages (Account, Purchasing Group, Cost Center, GL Account,
Material Group, Vendor, Profit Centers, UOMs, Purchasing Orgs) also has no `sort by` clause.
The user only reported Plants, so this plan scopes to Plant only — flag the rest to Josh as
a possible follow-up ticket if he wants consistent sorting across the whole page.

## Acceptance criteria
- `DESCRIBE PAGE PurchaseApprovals.UserPreferences` shows `sort by PlantNo asc` on both
  `comboBox11` and `comboBox8`'s `DataSource`.
- `DESCRIBE PAGE PurchaseApprovals.UserPreferences_NewEdit` shows `sort by PlantNo asc` on
  `comboBox8`'s `DataSource`.
- Runtime check: open User Preferences in the running app, open the "Plants" and "My
  Plants" dropdowns — options appear in ascending `PlantNo` order.

## Risks / gotchas
- Use **CREATE OR MODIFY** semantics in Studio Pro (just editing the data source property in
  place) — do not delete/recreate the widgets, that would lose their configuration.
- Don't confuse `comboBox8` on the two different pages — same widget name, different pages;
  verify by page + attribute (`UserPreferences_DefaultPlants`), not by widget name alone.
