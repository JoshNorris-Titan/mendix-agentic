# item-report-off — Item report page (standard Mendix mode off)

**Status:** Gate 2 approved (pre-approved by Josh) · **Updated:** 2026-11-05

## What Josh approved at Gate 1

Add a new page ZZ_SPB105.Item_Report_Off that lists every Item (ZZ_SPB105.Item) with its Name, in
a table a user can sort by Name, with the title "Item report". It uses the Atlas_Core.Atlas_Default
layout. No navigation or menu change, no security change, no other page changes.

## Requirements

1. A new page `ZZ_SPB105.Item_Report_Off`, title "Item report", layout `Atlas_Core.Atlas_Default`,
   no page parameters.
2. The table is **hand-built** (standard Mendix mode is off: `grid-tables.md`): a holder data view,
   a header row outside a list view, one row per Item inside it, both carrying the template class
   `app-tbl-items`. Not a Data grid 2.
3. One column, **Name**, showing `ZZ_SPB105.Item.Name`.
4. The Name header holds a link-style button `btnSortName`; clicking it flips ascending/descending.
   Default is ascending. The header shows ▲/▼ through a dynamic class.
5. Sorting and paging happen in the database: `DS_Item_ReportRows` retrieves one page (offset +
   page size 25) with a static sort per direction, and counts all Items into `TotalCount`.
6. Previous / Next buttons and a "21–40 of 132" status page through every Item; Prev hidden at the
   start, Next hidden at the end. No "Load more".
7. An empty message shows when there are no Items.
8. Every widget is named.
9. No change to navigation, menus, security, or any existing page.

## Out of scope

Filters or search; other columns (Status); row click; navigation/menu entry; any security
(access rules, module roles); any change to `Item_Overview`, `Item_SPB130`, `Item_Report_On`.

## Documents this touches

| Document | Module | Kind | Change |
|---|---|---|---|
| ZZ_SPB105 domain model: entity `ItemReportSelection` (non-persistent; `SortAscending`, `Offset`, `PageSize`, `TotalCount`, + `PageFirst`, `PageLast` added at build) | ZZ_SPB105 | domain model | modified (entity added) |
| `ZZ_SPB105.DS_ItemReportSelection_New` | ZZ_SPB105 | microflow | new |
| `ZZ_SPB105.DS_Item_ReportRows` | ZZ_SPB105 | microflow | new |
| `ZZ_SPB105.ACT_ItemReportSelection_SortByName` | ZZ_SPB105 | microflow | new |
| `ZZ_SPB105.ACT_ItemReportSelection_PagePrev` | ZZ_SPB105 | microflow | new |
| `ZZ_SPB105.ACT_ItemReportSelection_PageNext` | ZZ_SPB105 | microflow | new |
| `ZZ_SPB105.Item_Report_Off` | ZZ_SPB105 | page | new |
| `/theme/themesource/spbthrowaway_theme/web/main.scss` | SPBThrowaway_Theme | file | modified (table CSS) |

## Approach

Live model read over the connection (not disk). `ZZ_SPB105` holds `Item` (Name, Status: strings;
no access rules), `ACT_Item_New`, `ACT_Item_Other`, and pages `Item_Overview`, `Item_SPB130`,
`Item_Report_On` (a Data grid 2 version of this report, the mode-on twin). `Item_Report_Off` does
not exist. Project/module security is not readable over the connection on 11.12.6; `Item` has no
access rules and existing flows have no allowed roles, consistent with app security off, so the
holder needs no access rule and this ticket makes no security change. Theme module `main.scss` is
only an import, so no table CSS exists yet.

Build per `grid-tables.md` recipe B: a data view `dvItemReportSelection` sourced by
`DS_ItemReportSelection_New` (creates the holder: Offset 0, PageSize 25, SortAscending true);
header `cntItemHead`; list view `lstItems` (pageSize 50 ≥ PageSize) sourced by
`DS_Item_ReportRows($currentObject)`; empty container; pager. The rows flow splits on
`SortAscending` into two database retrieves (Name asc / Name desc) with range offset/amount from
the holder, and a separate count retrieve sets `TotalCount`; entity access off. Documents go at the
module root, matching every existing document in `ZZ_SPB105` (no folders exist).

## Decision log

- **Decision:** Hand-built table, not Data grid 2.
  **Why:** standard Mendix mode is off for this workspace (default), and the authoring guide's
  default for a table is `grid-tables.md`.
  **Alternatives:** Data grid 2 (that is what `Item_Report_On` proves in mode on).
  **Reversibility:** easy; delete the page and its flows.
- **Decision:** Holder carries only `SortAscending`, no `SortColumn` enumeration, and no filter /
  `SearchText` / `ErrorMessage` attributes.
  **Why:** one sortable column and no filters in the ticket; an enum with one value adds nothing.
  **Alternatives:** full recipe holder with `ENUM_ItemSort`.
  **Reversibility:** easy; add the enum when a second sortable column arrives.
- **Decision:** Recipe B (DS_ flow with offset/limit + count), not recipe A (XPath list view).
  **Why:** "every Item" is not bounded by an XPath, and a static sort bar can't be user-sorted.
  **Alternatives:** recipe A with two list views toggled by a page variable.
  **Reversibility:** easy.

## How we'll know it worked

- **Claude checks:** error check clean on every document above (domain model, five microflows,
  the page).
- **Claude runs:** none this run (Josh skipped review and verify). Unit tests: none (this project
  has no unit tests).
- **Needs Josh:** clicks in the running app: open Item_Report_Off (no menu entry; e.g. temporarily
  from a button or page URL); see Items sorted A→Z; click "Name" → Z→A, arrow flips; with > 25
  Items, Next/Previous move through pages and the status reads correctly; with no Items, the
  empty message shows.
- **Demo:** none this run (review step skipped by Josh). Otherwise: open page, sort twice, page once.

## Review

**Tier:** logic — new page with a data source, microflows, a non-persistent entity.
**Level:** 2 — single module, no security, no persistent data change.
**Plan critique:** not needed (not risk surface).

## Segments

None: one session.

## Status

Gate 4 built, 2026-11-05: every document above written over the connection; error check clean
on the domain model, all five microflows and the page. Saved, uncommitted. Review, verify and
summary skipped by Josh.

**Build decisions / deviations**
- Holder gained `PageFirst`/`PageLast` (set in `DS_Item_ReportRows`): a text template can only
  show attributes, so "21–40 of 132" needs them. Reverse: remove both attributes and the two
  member changes, and the status text's `{1}`/`{2}`.
- Prev/Next/empty/pager hidden with the dynamic class `app-hidden` (defined in the theme), not
  conditional visibility: page-gen's reference does not document the visibility object.
  Reverse: clear the widgets' dynamic classes.
- Added an H1 `txtReportTitle` "Item report" on the page: Atlas_Default doesn't render the page
  title in the body. Reverse: remove the widget.
- Sort arrow selectors cover both `.mx-link` and `.btn`; which one the link button renders as is
  unverified in the browser.
- Untested at runtime: whether the holder's `TotalCount`/`PageFirst`/`PageLast`, set server-side
  by the list's data-source flow, reach the client without a refresh (the recipe relies on it).
