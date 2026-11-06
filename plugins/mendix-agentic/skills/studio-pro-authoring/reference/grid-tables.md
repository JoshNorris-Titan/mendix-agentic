# Grid tables

Read this when a page needs a table or any tabular list: an overview, a report, child rows on a
detail page. The starter never uses Data grid 2 for new tables. Tables are hand-built on a CSS grid
and never send an unbounded list to the browser. Read `pages.md` first for naming, holders and
ACT_ buttons.

**Standard Mendix mode** (`"standardMendixMode": true` in the project's settings; session start
says so): this chapter is not for new tables. Build them as Data grid 2 from `page-gen-common`'s
`references/datagrid.md`, as `pages.md`, *Standard Mendix mode*, says. An existing hand-built table
keeps this recipe until a plan changes it.

A project that does use Data grid 2 (WebCoQuote, existing pages anywhere): styling inside the grid
can't be written over the connection and can be lost by other writes to the page. `pages.md`,
*Pages with a Data grid 2*, says what the suite checks and what goes to Josh.

## Mechanics: read Studio Pro's `page-gen-common` skill first

`read_file /skills/page-gen-common/SKILL.md`, then `references/common-objects.md`,
`references/widgets.md` and `references/data-sources.md`. Ignore its `datagrid.md` and its list
pattern (layout grid, Data grid 2, cards toggle): the starter replaces both with this recipe.

## The structure

```
DataView   dvOrderSelection         source: the holder (page parameter or DS_ flow)
  Container  cntOrderFilters        filter inputs bound to holder attributes
  Container  cntOrderHead           class "app-table-row app-table-head app-tbl-orders"
    Container  hdrNumber            class "app-table-cell"   + sort button + dynamic class
    Container  hdrCustomer …        one header cell per column
  ListView   lstOrders              class "app-table"  source: DS_Order_Rows(holder)
    Container  cntOrderRow          class "app-table-row app-tbl-orders"
      Container  cellNumber         class "app-table-cell"
        DynamicText txtRowNumber
      Container  cellCustomer …     one cell per column, same order as the header
  Container  cntOrdersEmpty         visible when TotalCount = 0
  Container  cntOrderPager          Previous / "21-40 of 132" / Next
```

- The header sits outside the list view, the rows inside it, and both carry the same table class
  (`app-tbl-orders`). That class holds the column template; nothing else has to stay in step.
- One cell container per column, in the same order in header and row. A cell with two widgets is
  still one cell.
- Name every widget (`hdr*`, `cell*`, `txtRow*`); CSS and tests select on `.mx-name-*`.

## Paging and sorting happen in the database

The older recipe this replaces sorted the whole list in memory and paged with the list view's own
"Load more". Both are out. Choose one of two data sources:

**A. Database source, for a set bounded by its XPath.** Child rows of one holder or one parent
(the lines of one order). `Pages$ListViewXPathSource` with an `xPathConstraint` that reads the page
parameter (`[Orders.OrderLine_Order = $Order]`), sort items in its `sortBar` (own attributes only).
Set the list view's `pageSize` at or above the realistic maximum and treat it as a list, not a
pager. If the set can grow without limit, use B.

**B. A DS_ microflow with offset and limit, plus a count.** Every overview and report.

The holder (`Orders.OrderSelection`, non-persistent) carries `SearchText`, the filter attributes,
`SortColumn` (an enumeration), `SortAscending`, `Offset` (integer, starts 0), `PageSize` (25, set
by the flow that creates the holder; no attribute defaults), `TotalCount`, and `ErrorMessage`.
Paging is always `Offset` plus `TotalCount`, never a page number (the account list's
`Core.AccountSelection` too).

`DS_Order_Rows(OrderSelection)` returns the rows for one page:

1. Build the constraint from the holder's filters.
2. Split on `SortColumn` (and `SortAscending`). Each branch is one database Retrieve with that
   sort set statically and a custom range: offset `$OrderSelection/Offset`, amount
   `$OrderSelection/PageSize`. The database sorts and cuts; the app never sees the rest.
3. A separate database Retrieve with the same constraint and an aggregate Count sets
   `TotalCount`. Mendix turns a retrieve used only for a count into a SQL count (re-check on 11.15).
4. Return the page of rows.

A column that sorts on an associated attribute either uses a reference path in the retrieve's sort,
if 11.15's retrieve allows it (unverified), or keeps a copied sort attribute on the row entity,
maintained by the flow that changes the source. Never sort in memory.

The list view's `pageSize` must be at least the holder's `PageSize`, so the client never shows its
own "Load more" (seen on 11.12.2; re-check).

```json
{"$Type":"Pages$ListView","name":"lstOrders","pageSize":50,"editable":false,
 "scrollDirection":"Vertical","numberOfColumns":1,"templates":[],"tabIndex":0,
 "appearance":{"$Type":"Pages$Appearance","class":"app-table","style":"","dynamicClasses":"",
               "designProperties":{}},
 "dataSource":{"$Type":"Pages$MicroflowSource","forceFullObjects":false,
  "microflowSettings":{"$Type":"Pages$MicroflowSettings","microflow":"Orders.DS_Order_Rows",
   "parameterMappings":[{"$Type":"Pages$MicroflowParameterMapping",
     "parameter":"Orders.DS_Order_Rows.OrderSelection","expression":"$currentObject"}],
   "outputMappings":[],"progressBar":"None","asynchronous":false,"formValidations":"None"}}}
```

This is the `value` of one `add` operation, shown without its `widgets` (the `cntOrderRow` tree
above). Copy the parameter's real `$QualifiedName` from the microflow; names are illustrative.
The list view sits inside `dvOrderSelection`, so `$currentObject` is the holder. Never map it
with `variable: {"widget": "dvOrderSelection"}`: on 11.15.0 that gives "arguments … need to be
refreshed" (`pages.md`).

## The DS_ flow runs with entity access off

`scripts/ds-smoke.mjs` finds a `DS_` flow that would trip over this before the app runs.

`Offset`, `PageSize` and `TotalCount` are set by flows only, so the role's access rule on the
holder gives them `ReadOnly`. A `DS_` flow that runs with entity access on cannot then write
`TotalCount`: the error check is clean, but the page's data source fails at runtime, and only the
browser console shows it (seen on 11.15.0, Ameristar Orion X, `Core.DS_Account_Rows`).

So every `DS_` flow that writes its holder:

- leaves `applyEntityAccess` off, and
- is gated by `allowedModuleRoles`: exactly the roles that open the page, nothing broader;
- reads rows with a constraint that already matches what the role may see (the retrieve does not
  apply the access rules for it), and says both points in its Documentation.

Making `TotalCount` `ReadWrite` for the role would also work, but it lets the client change a
value only the flow should set. The starter does not do that.

## Previous / Next, never "Load more"

- `btnOrdersPrev` calls `ACT_OrderSelection_PagePrev`: `Offset = max(0, Offset - PageSize)`, then
  change the holder with refresh in client so the list's source re-runs.
- `btnOrdersNext` calls `ACT_OrderSelection_PageNext`: `Offset = Offset + PageSize`.
- Hide or disable Prev when `Offset = 0`, Next when `Offset + PageSize >= TotalCount`.
- `txtOrderPageStatus` shows "21-40 of 132". Any filter or sort change resets `Offset` to 0.

## Sorting from the header

Each sortable header cell holds a link-style button (`btnSortNumber`) that calls
`ACT_OrderSelection_SortBy` with the column as a literal: same column flips `SortAscending`, a new
column sets it and resets direction and `Offset`. A button, not a click on the container, so
keyboard users can sort. The arrow is a dynamic class on the header cell:

```
if $currentObject/SortColumn = Orders.ENUM_OrderSort.Number
then (if $currentObject/SortAscending then 'app-sort-asc' else 'app-sort-desc') else ''
```

## The CSS (in the project's theme module, see `styling.md`)

```scss
.app-tbl-orders {                      // one template class per table
  display: grid;
  grid-template-columns: minmax(120px, 1fr) minmax(200px, 3fr) minmax(160px, 2fr) 120px 96px;
  column-gap: var(--app-space-4);
  align-items: center;
  padding: var(--app-space-2) var(--app-space-4);
  border-bottom: 1px solid var(--app-border);
}
.app-table-cell { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.app-table-head { font-weight: 600; color: var(--app-text-muted); border-bottom-width: 2px; }
.app-sort-asc  .mx-text::after { content: "\25B2"; }
.app-sort-desc .mx-text::after { content: "\25BC"; }
```

- Flexible columns are `minmax(<floor>, Nfr)`; fixed-content columns (a date, a status pip) are
  plain px tracks.
- `min-width: 0` on the cell is load-bearing: without it one long value widens its track and the
  rows stop lining up.
- A second table gets its own template class beside these; the cell, head and list rules are shared.
- The list view's own item padding, border and background must be reset under `.app-table`, so the
  row container owns them. Check the selector that actually wins in the browser; a reset keyed on
  `.mx-listview-item` matched nothing on 11.12.2.

## Row click

Put the click on the row container's own action (opening the row through an `ACT_` flow), not on
the list view's click action, and also give the row a real link or button for keyboard users.
Selection highlight is a dynamic class on the row comparing it with the holder's selected object.
