# SPB150 — Vendor report page

**Status:** Gate 2 approved (pre-approved by Josh for this proof run) · **Updated:** 2026-11-05

## What Josh approved at Gate 1

Add a new page SalesQuotation.Vendor_Report_SPB150 that lists every vendor (the SalesQuotation
module's vendor master entity) with its name, in a table a user can sort by name, with the title
"Vendor report". Use the same layout as the module's other overview pages. No navigation or menu
change, no security change, no other page changes.

## Requirements

1. A new page `SalesQuotation.Vendor_Report_SPB150` exists; its title is "Vendor report".
2. It uses the same layout and structure as the module's overview pages (live read of
   `CustomerMaster_Overview`): layout `DataConnect_UI.DC_Default`, a full-width layout grid with one
   row and one column, an H2 heading text, then the table.
3. The table is a **Data grid 2** (standard Mendix mode) over every `SalesQuotation.VendorMaster`
   record (database source, no constraint).
4. It has one column, "Vendor name", showing `VendorMaster.VendorName`, sortable (with a text
   filter, as the overview pages' columns have).
5. The page is read-only: no New/Edit/Delete buttons.
6. Every widget is named.
7. No navigation, menu, security (page roles, entity access) or other page changes.

## Out of scope

Navigation and menus; page access roles and entity access rules; other VendorMaster attributes;
any change to existing pages.

## Documents this touches

| Document | Module | Kind | Change |
|---|---|---|---|
| Vendor_Report_SPB150 (planned `Administration/Pages`; built at module root, see Status) | SalesQuotation | page | new |

## Approach

Live model read (connection): `VendorMaster` has `VendorNo`, `VendorName` (string), `SAPVendorNo`,
`Email`, `ContactName`; no page named Vendor_Report_SPB150 exists. The module's overview pages
(`*_Overview` in `Administration/Pages`) use `DataConnect_UI.DC_Default` with a layout grid holding
an H2 dynamic text and a Data grid 2. Create the page in one `pg_patch_page` root replace that
copies that structure, with a Data grid 2 per Mendix's `page-gen-common` datagrid recipe, then
error-check it.

## Decision log

- **Decision:** Table widget is Data grid 2.
  **Why:** `standardMendixMode: true` (tables are Data grid 2), and the module's overview pages
  already use Data grid 2, so it matches the app.
  **Alternatives:** List view or a hand-built table (off-rule here, and doesn't sort by column).
  **Reversibility:** Edit or delete the page in Studio Pro.
- **Decision:** Place the page in `Administration/Pages`.
  **Why:** That is where every `*_Overview` page of the module lives.
  **Alternatives:** `User/SalesAssociate/Pages` (where `VendorMaster_New` sits).
  **Reversibility:** Move the document in Studio Pro.
- **Decision:** No page roles are set.
  **Why:** The ticket forbids a security change; the page is unreachable until roles and a route
  are added later.
  **Alternatives:** Grant Administrator/SalesAssociate (a security change, out of scope).
  **Reversibility:** Set allowed roles in the page properties.

## How we'll know it worked

- **Claude checks:** error check clean on Vendor_Report_SPB150; read back the page structure.
- **Claude runs:** nothing (proof run; never saves or runs; no unit tests on this project).
- **Needs Josh:** Ctrl+S; to see it, temporarily give the page a role and open it, sort by
  Vendor name both ways, filter by a name fragment.
- **Demo:** none for this proof run.

## Review

**Tier:** logic — a new page with a data source.
**Level:** 2 — one new page, read-only, no flows.
**Plan critique:** not needed

## Segments

None.

## Status

Gate 3 (build) done 2026-11-05: page created over the connection, error check clean, live in
Studio Pro and unsaved. Deviation: the page tool cannot set a folder, so the page sits at the
SalesQuotation module root, not `Administration/Pages` (Josh can drag it in Studio Pro). Layout grid
column weight set to 12 (the overview pages use auto, -1; same full-width result). Gate 4 review
(level 2) done: no blockers; one should-fix (folder placement), left unfixed as Josh asked. Mirror, verify and summary skipped for this proof run.
