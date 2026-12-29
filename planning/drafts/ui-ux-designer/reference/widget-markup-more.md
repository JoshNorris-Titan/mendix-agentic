# More widgets: Data grid 2 and popup windows

The rest of `widget-markup.md`: its notation and class rules apply here too.

## Data grid 2 (pluggable widget)

```html
<div class="mx-name-{Name} {class} widget-datagrid">
  <div class="table-header widget-datagrid-top-bar">
    <div class="widget-datagrid-paging-top">
      <div class="widget-datagrid-tb-start"></div><div class="widget-datagrid-tb-end"></div>
    </div>
  </div>
  <div class="widget-datagrid-content">
    <div class="table widget-datagrid-grid" role="grid" style="grid-template-columns: minmax(auto, 1fr) minmax(auto, 1fr) 54px;">
      <div class="widget-datagrid-grid-head" role="rowgroup">
        <div class="tr" role="row">
          <div class="th" role="columnheader" aria-sort="none" data-column-id="0" title="{header}">
            <div class="column-container" id="{id}-column0">
              <div class="align-column-left clickable column-header" role="button" tabindex="0" aria-label="sort {header}">
                <span>{header}</span>
                <svg class="svg-inline--fa fa-arrows-alt-v fa-w-8" aria-hidden="true" viewBox="0 0 256 512">…</svg>
              </div>
              <div class="filter-container" data-focusindex="0">…column filter, below…</div>   ← column with a filter
            </div>
          </div>
          …one th per column…
          <div class="column-selector th" role="columnheader" aria-label="Column selector" title="Column selector">
            <div class="column-selector-content">
              <button class="btn btn-default column-selector-button" aria-label="Column selector" aria-haspopup="true" aria-expanded="false">…eye icon…</button>
            </div>
          </div>                                                                              ← columns can be hidden
        </div>
      </div>
      <div class="table-content widget-datagrid-grid-body" role="rowgroup">
        <div class="tr [tr-selected]" role="row">
          <div class="align-column-left td [td-borders]" role="gridcell" data-position="0,0" tabindex="0">
            <span class="td-text">{value}</span>                                               ← an attribute column
          </div>
          <div class="align-column-left td td-custom-content" role="gridcell" data-position="1,0" tabindex="-1">…widgets…</div>   ← custom content
          <div class="column-selector td" role="gridcell" tabindex="-1"></div>
        </div>
      </div>
    </div>
  </div>
  <div class="table-footer widget-datagrid-footer">
    <div class="widget-datagrid-paging-bottom">
      <div class="widget-datagrid-pb-start"></div>
      <div class="widget-datagrid-pb-end">
        <div class="pagination-bar" aria-label="Pagination">
          <button class="btn pagination-button" aria-label="Go to first page" [disabled]>…</button>
          <button class="btn pagination-button" aria-label="Go to previous page" [disabled]>…</button>
          <span class="sr-only sr-only-focusable">Currently showing 1 to 20 of 134</span>
          <div class="paging-status" aria-hidden="true">1 to 20 of 134</div>
          <button class="btn pagination-button" aria-label="Go to next page">…</button>
          <button class="btn pagination-button" aria-label="Go to last page">…</button>
        </div>
      </div>
    </div>
  </div>
</div>
```

- The grid's columns are an inline style on `.widget-datagrid-grid`, and its form depends on the
  app's Data grid 2 version: older ones write `style="grid-template-columns: …"` directly, newer
  ones (data widgets 3.x with the theme rule that reads it) write the custom property
  `--widgets-grid-template-columns: …`. Check which: search the app's
  `deployment/web/widgets/com/mendix/widget/web/datagrid/Datagrid.mjs` for `gridTemplateColumns`
  (the direct style) or `--widgets-grid-template-columns`. The wrong one stacks every cell in one
  column. One entry per visible column: `minmax(auto, 1fr)` for auto-fill, `{n}px` for a fixed width, `max-content` for
  auto-fit; the column selector adds `54px` at the end.
- The first row's cells get `td-borders`; only the first cell of the grid has `tabindex="0"`.
- Column alignment: `align-column-left|center|right`. A sortable header has `clickable`;
  sorted, `aria-sort="ascending|descending"` and the arrow icon becomes `fa-long-arrow-alt-up|down`.
- Paging buttons use `svg.pagination-icon` with `step-backward`, `backward`, `forward`,
  `step-forward`. A virtual-scrolling grid has no paging bar; a "load more" grid has, between
  `-pb-start` and `-pb-end`, `<div class="widget-datagrid-pb-middle"><button class="btn btn-primary widget-datagrid-load-more" tabindex="0">{caption}</button></div>`
  while there are more rows.
- Selection with check boxes adds a first column `th.widget-datagrid-col-select` /
  `td.widget-datagrid-col-select` holding `<input type="checkbox">`, and the grid root gets
  `widget-datagrid-selectable-rows widget-datagrid-selection-method-checkbox`.
- Header widgets (the grid's header placeholder) sit in `.widget-datagrid-tb-start`.

### Data grid filters

Text, number and date filters share one shape:

```html
<div class="filter-container" data-focusindex="0">
  <div class="filter-selector">                                     ← adjustable filters only
    <div class="filter-selector-content">
      <button class="btn btn-default filter-selector-button button-icon contains" aria-label="Search type" aria-haspopup="true"> </button>
      <ul class="filter-selectors hidden">…<li class="filter-listitem [filter-selected]">…</li>…</ul>
    </div>
  </div>
  <input class="form-control filter-input" type="text" aria-label="{screen reader caption}" placeholder="{placeholder}" value="">
</div>
```

`filter-input` only when the filter is adjustable (has the selector). The selector's icon class names
the function (`contains`, `startsWith`, `equal`, `greater`, …). The drop-down filter is a combo box
look-alike inside `filter-container` (`dropdown-filter`). The filter icons need the data widgets'
fonts (they are in the compiled theme).

## Popup window (a page opened as a popup)

The client wraps a popup page in a window and adds the grey underlay behind it, both at the end of
`body`:

```html
<div class="modal-dialog {page classes} mx-window mx-window-active" role="dialog" aria-modal="true"
     aria-labelledby="{id}_caption" tabindex="-1" style="z-index: 102;">
  <div class="modal-content mx-window-content" style="height: 100%; display: flex; flex-direction: column;">
    <div class="modal-header mx-window-header" style="flex: 0 0 auto;">
      <button type="button" class="close" title="close" aria-label="close">×</button>
      <h4 id="{id}_caption" class="">{page title}</h4>       ← 11.15+: also role="heading" aria-level="2"
    </div>
    <div class="modal-body mx-window-body" style="flex: 1 1 auto;">…the popup layout's content…</div>
  </div>
</div>
<div class="mx-underlay" style="z-index: 101;"></div>      ← modal popups only
```

Inside `.mx-window-body` comes the popup **layout**. Atlas Core's `PopupLayout` (the one most popup
pages use) is one scroll container whose center region holds the page:

```html
<div class="mx-scrollcontainer mx-scrollcontainer-horizontal mx-scrollcontainer-fixed mx-name-scrollContainer1"
     style="--toggleable-sidebar-width: 0px">
  <div class="mx-scrollcontainer-center region-content">
    <div class="mx-scrollcontainer-wrapper">
      <div class="mx-placeholder">…the popup page's own widgets…</div>
    </div>
  </div>
</div>
```

The page's widgets themselves usually start with a full-width layout grid
(`mx-layoutgrid mx-layoutgrid-fluid container-fluid`) or a data view, which give the content its
inner spacing; the body itself adds little, so content put straight into `.mx-window-body` sits
against the window's edge. A project's own popup layout: read its compiled file in
`deployment/web/layouts/` for its classes.

There is no `.mx-page` in a popup: the page's classes go on `.modal-dialog`. The theme makes
`.mx-window` 600px wide unless the page sets a size (then `style` carries `width`/`height`). The
client places it at `top = max(20, 0.7 × (viewport height / 2 − height / 2))`,
`left = max(20, viewport width / 2 − width / 2)`; the page builder's popup helper does the same.
