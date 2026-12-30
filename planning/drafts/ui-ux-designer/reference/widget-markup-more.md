# More widgets: Data grid 2, popup windows, the top bar and menu

The rest of `widget-markup.md`: its notation and class rules apply here too.

## Data grid 2 (pluggable widget)

Filters, widths and custom content were checked against Data widgets 3.5.0; other versions may differ a little.

```html
<div class="mx-name-{Name} {class} widget-datagrid">
  <div class="table-header widget-datagrid-top-bar">
    <div class="widget-datagrid-paging-top">
      <div class="widget-datagrid-tb-start"></div><div class="widget-datagrid-tb-end"></div>
    </div>
  </div>
  <div class="widget-datagrid-content">
    <div class="table widget-datagrid-grid" role="grid" style="grid-template-columns: 1fr 1fr 54px; --widgets-grid-template-columns: 1fr 1fr 54px;">
      <div class="widget-datagrid-grid-head" role="rowgroup">
        <div class="tr" role="row">
          <div class="th" role="columnheader" aria-sort="none" data-column-id="0" title="{header}">
            <div class="column-container" id="{id}-column0">
              <div class="align-column-left clickable column-header" role="button" tabindex="0" aria-label="sort {header}">
                <span>{header}</span>
                <svg data-ux-icon="sort"></svg>                                            ← sortable columns only
              </div>
              <div class="filter">…column filter, below…</div>   ← column with a filter
            </div>
          </div>
          …one th per column…
          <div class="column-selector th" role="columnheader" aria-label="Column selector" title="Column selector">
            <div class="column-selector-content">
              <button class="btn btn-default column-selector-button" aria-label="Column selector" aria-haspopup="true" aria-expanded="false"><svg data-ux-icon="columns"></svg></button>
            </div>
          </div>                                                                              ← columns can be hidden
        </div>
      </div>
      <div class="table-content widget-datagrid-grid-body" role="rowgroup">
        <div class="tr [tr-selected]" role="row">
          <div class="align-column-left td [td-borders]" role="gridcell" data-position="0,0" tabindex="0">
            <span class="td-text">{value}</span>                                               ← an attribute column
          </div>
          <div class="align-column-left td" role="gridcell" data-position="1,0" tabindex="-1"><div class="td-custom-content">…widgets…</div></div>   ← custom content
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
          <button class="btn pagination-button" aria-label="Go to first page" [disabled]><svg data-ux-icon="page-first"></svg></button>
          <button class="btn pagination-button" aria-label="Go to previous page" [disabled]><svg data-ux-icon="page-previous"></svg></button>
          <span class="sr-only sr-only-focusable">Currently showing 1 to 20 of 134</span>
          <div class="paging-status" aria-hidden="true">1 to 20 of 134</div>
          <button class="btn pagination-button" aria-label="Go to next page" [disabled]><svg data-ux-icon="page-next"></svg></button>
          <button class="btn pagination-button" aria-label="Go to last page" [disabled]><svg data-ux-icon="page-last"></svg></button>
        </div>
      </div>
    </div>
  </div>
</div>
```

- **Icons:** `data-ux-icon` is swapped for the widget's real drawing. There are `sort`, `sort-up`, `sort-down`, `columns`, `page-first`,
  `page-previous`, `page-next`, `page-last`, `calendar`, `filter-arrow`, `filter-clear`, `combobox-arrow` and `combobox-clear`.
- Set the grid's columns both ways, since which one it reads depends on the app's Data grid 2 version:
  `style="grid-template-columns: {columns}; --widgets-grid-template-columns: {columns}"`. One entry per visible column: `1fr` for
  auto-fill, `{n}fr` for a manual width, `minmax(auto, auto)` for auto-fit; the column selector adds `54px` at the end.
- The first row's cells get `td-borders`; only the first cell of the grid has `tabindex="0"`.
- Column alignment: `align-column-left|center|right`. A sortable header has `clickable`;
  sorted, `aria-sort="ascending|descending"` and the icon becomes `sort-up` or `sort-down`. The column the list already
  opens sorted by (`"sort"` in its data source in the build) starts that way.
- `showPagingButtons` in the build: `always` keeps the page buttons when the list is empty; otherwise they go then. With one page they show, all four switched off. A virtual-scrolling grid has no paging bar; a "load more" grid has, between
  `-pb-start` and `-pb-end`, `<div class="widget-datagrid-pb-middle"><button class="btn btn-primary widget-datagrid-load-more" tabindex="0">{caption}</button></div>`
  while there are more rows.
- Selection with check boxes adds a first column `th.widget-datagrid-col-select` /
  `td.widget-datagrid-col-select` holding `<input type="checkbox">`, and the grid root gets
  `widget-datagrid-selectable-rows widget-datagrid-selection-method-checkbox`.
- Header widgets (the grid's header placeholder) sit in `<div class="widget-datagrid-header header-filters">`, between the top bar and
  the content. The top bar is there only with paging or a selection count at the top.
- When a click on a row does something, its cells also get `clickable`.

### Data grid filters

Text and number filters share this shape. A date filter also has
`<button class="btn btn-default btn-calendar" aria-label="Show calendar"><svg data-ux-icon="calendar"></svg></button>` after the input.

```html
<div class="filter-container" data-focusindex="0">
  <div class="filter-selector">                                     ← adjustable filters only
    <div class="filter-selector-content">
      <button class="btn btn-default filter-selector-button button-icon contains" aria-label="Search type" aria-haspopup="true"> </button>
      <ul class="filter-selectors hidden">…<li class="filter-listitem [filter-selected]">…</li>…</ul>
    </div>
  </div>
  <input class="form-control filter-input" type="text" aria-label="{screen reader caption}" [placeholder="{placeholder}"] value="">
</div>
```

`filter-input` only when the filter is adjustable (has the selector). The selector's icon class names
the function (`contains`, `startsWith`, `equal`, `greater`, …). The filter icons need the data widgets'
fonts (they are in the compiled theme).

**No hint unless the build has one:** an empty `placeholder` means an empty box, date filters included. Don't add `mm/dd/yyyy`.

The drop-down filter has no `filter-container`:

```html
<div class="widget-dropdown-filter form-control variant-select" [data-empty="true"] role="combobox" tabindex="0">
  <div class="widget-dropdown-filter-input-container">
    <span class="widget-dropdown-filter-toggle">{value, or the empty caption: `emptySelectionCaption`, often "Select"}</span>
    <div class="widget-dropdown-filter-controls">
      <button class="widget-dropdown-filter-clear" aria-label="Clear selection"><svg data-ux-icon="filter-clear"></svg></button>   ← clearable, with a value
      <svg data-ux-icon="filter-arrow"></svg>
    </div>
  </div>
  <div class="widget-dropdown-filter-popover" style="position: absolute; z-index: 60" hidden>       ← the open list
    <div class="widget-dropdown-filter-menu-slot">
      <ul class="widget-dropdown-filter-menu" role="listbox">
        <li class="widget-dropdown-filter-menu-item" role="option" aria-selected="false" [data-selected]><span class="widget-dropdown-filter-menu-item-text">{choice}</span></li>
      </ul>
    </div>
  </div>
</div>
```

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
`.mx-window` 600px wide unless the page sets a size (then `style` carries `width`/`height`). The page builder places it.

## The app's top bar and menu

Only when a design shows whole screens. This is Atlas's own layout, `Atlas_Core.Atlas_Default`; for any other, read
`deployment/web/layouts/<the layout>.js` and keep its regions, names and classes. The menu is closed (icons only) unless the
layout says `initiallyOpen`.

```html
<div class="mx-scrollcontainer mx-scrollcontainer-vertical mx-scrollcontainer-fixed mx-name-layoutContainer">
  <div class="mx-scrollcontainer-top region-topbar" style="--sidebar-size: min-content"><div class="mx-scrollcontainer-wrapper">
    <div class="mx-name-layoutGrid1 mx-layoutgrid mx-layoutgrid-fluid container-fluid"><div class="row"><div class="col-lg-12 col-md-12 col-12">
      <div class="mx-name-container1 topbar-content flex-row flex-nowrap" style="flex: var(--flex-grow)">
        <button type="button" class="btn mx-button mx-name-sidebarToggle3 toggle-btn btn-lg spacing-inner-top spacing-inner-right spacing-inner-bottom spacing-inner-left btn-primary"
          title="Toggle Menu" aria-label="Toggle Menu" aria-expanded="false"><span class="mx-icon-filled mx-icon-navigation-menu" aria-hidden="true"></span> </button>
        <div class="mx-name-layoutGrid2 mx-layoutgrid mx-layoutgrid-fluid navbar-brand"><div class="row align-children-center">
          <div class="col-lg col-md col"><div class="mx-image-viewer mx-name-staticImage1"><img src="img/Atlas_Core$Layout$logo.svg" alt="" role="img"></div></div>
          <div class="col-lg-auto col-md-auto col-auto align-self-center"><div class="mx-name-languageSelector1 widget-language-selector popupmenu">
            <div class="popupmenu-trigger popupmenu-trigger-alignment" aria-label="Language selector" tabindex="0"><span class="current-language-text">{language}</span>
              <span class="language-arrow" aria-hidden="true"><div class="arrow-image arrow-down"></div></span></div></div></div>
        </div></div>
      </div>
    </div></div></div>
  </div></div>
  <div class="mx-scrollcontainer-middle"><div class="mx-scrollcontainer-wrapper mx-scrollcontainer-nested">
    <div class="mx-scrollcontainer mx-scrollcontainer-horizontal mx-scrollcontainer-fixed mx-scrollcontainer-shrink [mx-scrollcontainer-open]" style="--toggleable-sidebar-width: 232px">
      <div class="mx-scrollcontainer-left region-sidebar mx-scrollcontainer-toggleable" style="--sidebar-size: 232px"><div class="mx-scrollcontainer-wrapper">
        <div class="mx-navigationtree mx-name-navigationTree3" tabindex="-1"><div class="navbar-inner"><ul role="menu">
          <li class="" role="none"><a href="#" role="menuitem" class="[active]" title="{caption}">{icon} {caption}</a></li>
          <li class="mx-navigationtree-has-items [mx-navigationtree-collapsed]" role="none"><a href="#" role="menuitem" class="dropbox" title="{caption}">{icon} {caption}<span class="caret"></span></a><ul role="menu">…</ul></li>
        </ul></div></div>
      </div></div>
      <div class="mx-scrollcontainer-center region-content"><div class="mx-scrollcontainer-wrapper"><div class="mx-placeholder">{{design}}</div></div></div>
    </div>
  </div></div>
</div>
```

The menu's items, captions and icons are in the layout file. The screen scrolls inside the frame, as in the app, with this in the
shared `css`: `.mx-page{height:668px} .mx-page .mx-scrollcontainer-middle{min-height:0;overflow:hidden}`. A pop-up's markup goes inside
`{{design}}` like the rest.
