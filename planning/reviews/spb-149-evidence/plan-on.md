# item-report-on — Item report page

**Status:** Gate 2 approved (pre-approved by Josh) · **Updated:** 2026-11-05

## What Josh approved at Gate 1

A new screen, "Item report", that lists every item by its name in a table the user can sort by
name. No menu or navigation change, no change to who can see what, and no other screen changes.

## Requirements

1. A new page `ZZ_SPB105.Item_Report_On` exists, using layout `Atlas_Core.Atlas_Default`.
2. The page title is "Item report".
3. The page lists every `ZZ_SPB105.Item` (database source, no constraint) in a **Data grid 2**
   (standard Mendix mode).
4. The grid has one column, header "Name", showing `ZZ_SPB105.Item.Name`, sortable.
5. No navigation, menu, security (page roles, access rules) or other page changes.

## Out of scope

Navigation/menu entries, allowed roles on the page, entity access rules, the Status attribute,
any change to `Item_Overview` or `Item_SPB130`.

## Documents this touches

| Document | Module | Kind | Change |
|---|---|---|---|
| ZZ_SPB105.Item_Report_On | ZZ_SPB105 | page | new |

## Approach

Live model read (over the connection): `ZZ_SPB105.Item` has attributes `Name`, `Status` and no
access rules; no page `Item_Report_On` exists; `Item_Overview` already uses a Data grid 2 on Item
with a sortable Name column. Build the new page with the page tools at the module root (where the
module's two other pages live), one container holding a Data grid 2 on Item, database source,
Name column sortable, other grid settings at the widget's defaults.

## Decision log

- **Decision:** Page placed at the module root.
  **Why:** ZZ_SPB105 has no folders; both existing pages sit at the root.
  **Alternatives:** a new Pages folder.
  **Reversibility:** trivial (move in Studio Pro).
- **Decision:** No allowed roles set on the page.
  **Why:** ticket says no security change; Item has no access rules anyway.
  **Alternatives:** grant roles (out of scope).
  **Reversibility:** trivial; note the page is unreachable to users until roles are granted.

## How we'll know it worked

- **Claude checks:** error check clean on `ZZ_SPB105.Item_Report_On`.
- **Claude runs:** unit tests: none (this project has no unit tests).
- **Needs Josh:** open the page in the running app (no menu entry: via a temporary link or
  Studio Pro's page preview), confirm the title "Item report", every item listed, click the Name
  header to sort ascending/descending.
- **Demo:** skipped for this run (review, verify and summary steps skipped by Josh).

## Review

**Tier:** logic — a page with a data source.
**Level:** 2 — single new page, no flows or security.
**Plan critique:** not needed

## Segments

None.

## Status

Gate 4 built 2026-11-05: `ZZ_SPB105.Item_Report_On` created (Data grid 2 `dgItemReport` in
container `cntReport`), error check clean. Saved, uncommitted. Review/verify/summary skipped at
Josh's request.
