# What Mendix puts on the screen, widget by widget

An approved design is built from the markup the Mendix client really renders, so the app's own
compiled theme styles it exactly as it styles the running app. This page is that markup, one
widget at a time, read from the Mendix 11.12 / 11.15 client and its pluggable widgets
(Data widgets 3.x, Combo box 2.7). Copy the shapes; fill in realistic names and data.

Notation: `[x]` is present only in the case named after it; `{…}` is filled in; `←` is a note.
Every element is a real HTML element with exactly these classes; leave out what the case
doesn't have, add nothing Mendix wouldn't.

## Rules every widget follows

- **Class list.** Two parts. The page compiler hands every widget one string:
  `mx-name-{Name} {Class} {design-property classes}`, in that order (the design-property classes in
  the order the properties were set; e.g. `"mx-name-actionButton4 btn-lg spacing-outer-left-medium"`
  in a compiled page). The widget then adds its **own** classes around that string, before and/or
  after, exactly where each section below shows them: a Text puts `mx-text` before it, a button puts
  `btn mx-button` before and `btn-{style}` after, an input's form group puts its type class and
  `form-group` after. Dynamic classes come last. Example: a Text named `txtTotal` with Class
  `order-total` and the design properties Alignment Center + Weight Bold →
  `class="mx-text mx-name-txtTotal order-total text-center d-block text-bold"`.
  The design-property classes come from every module's `themesource/<module>/web/design-properties.json`
  (Atlas's spacing is `spacing-outer-bottom-medium`, `spacing-inner-left` and so on); read the
  file rather than guessing a class.
- **Hidden means absent.** A widget whose visibility is false is not in the DOM at all; there is
  no hidden element to style. Show the state the design is about, and switch states with the
  page's click helpers (`page.md`).
- **Empty text is a no-break space.** A Text, Label or group-box caption with no text renders one
  U+00A0 (`&nbsp;`), so `:empty` never matches it.
- **Ids.** Mendix ids are random per session (`{widgetId}_{random}_{n}`). Use any unique id where a
  label must point at its control; never style by id.
- **Style property.** A widget's *Style* goes on the same element as its classes, as `style=""`.
  Use it only where the app's widget really has a Style.

## Where a design sits: the page around it

A content page is wrapped by the client:

```html
<div class="mx-page {layout class} {page class}">  ← e.g. layout-atlas layout-atlas-responsive-default
  …the layout's regions; the page's content sits in the Main placeholder…
</div>
```

The Atlas layouts' classes: `Atlas_Default` → `layout-atlas layout-atlas-responsive-default`,
`Atlas_TopBar` → `layout-atlas layout-atlas-responsive-topbar`, `Atlas_SideBar` →
`layout-atlas layout-atlas-responsive-sidebar`. A project's own layout carries its own Class. Many
theme rules key off these on `.mx-page`, so a design sets the page's classes through the page
builder's `pageClass` (it wraps the markup in that `div.mx-page`) rather than writing them by hand.

A design shows **only the part that changes**, plus a slim edge of what surrounds it: the heading
above, the neighbouring widgets, the edge of the grid it sits in. Don't draw the menu bar or the
whole layout unless they are what changes.

## Layout grid

```html
<div class="mx-name-{Name} mx-layoutgrid mx-layoutgrid-fluid [container-fluid] {class}">
  <div class="row [align-children-center] [no-gutters] {row class}">
    <div class="col-lg-{w} col-md-{tw} col-{pw} [align-self-center|align-self-start] {column class}">…</div>
  </div>
</div>
```

- Width Full width → `mx-layoutgrid-fluid`; Fixed width → `mx-layoutgrid-fixed` (plus `container`
  when not inside another grid, 11.12).
- `container-fluid` is added by the compiler to a full-width grid that is not nested in another
  grid (not inside a snippet).
- Column weights: a number → `col-lg-4`; auto-fill → `col-lg` (no number); auto-fit → `col-lg-auto`.
  Desktop is `col-lg-*`, tablet `col-md-*`, phone `col-*`. A column set to 12/12/12 is
  `col-lg-12 col-md-12 col-12`.
- Row: `row`, then vertical alignment Center → `align-children-center`, then no space between
  columns → `no-gutters`, then the row's Class.

## Container

```html
<div class="mx-name-{Name} {class}" [role="button" tabindex="0"] [aria-hidden="true"]>…</div>
```

Adds no class of its own. Render mode changes the tag (`section`, `article`, `header`, `footer`,
`main`, `nav`, `aside`), never to a span or heading. With an on-click action it gets
`role="button" tabindex="0"`.

## Text

```html
<span class="mx-text mx-name-{Name} {class}">{caption}</span>
```

Render mode Text → `span`, Paragraph → `p`, H1–H6 → `h1`–`h6`; the classes stay the same.

## Label

```html
<label id="{id}" class="mx-name-{Name} {class}">{caption}</label>
```

## Action button

Render type Button:

```html
<button type="button" class="btn mx-button mx-name-{Name} {class} btn-{style}" title="{tooltip}"
        data-button-id="{id}" data-disabled="false">{icon} {caption}</button>
```

Render type Link:

```html
<a class="mx-link mx-name-{Name} {class}" href="#" role="button" title="{tooltip}"
   data-button-id="{id}" data-disabled="false">{icon} {caption}</a>
```

- Button style → `btn-default`, `btn-primary`, `btn-inverse`, `btn-info`, `btn-success`,
  `btn-warning`, `btn-danger` (always last in the list). A link ignores Button style.
- There is always one space between the icon and the caption, even with no icon.
- `title` is always there (`""` with no tooltip); `aria-label="{tooltip}"` only when the caption is empty.
- An action that can't run: a button gets `disabled data-disabled="true" aria-disabled="true"`;
  a link gets `tabindex="-1" data-disabled="true" aria-disabled="true"`.

### Icons

```html
<span class="mx-icon-lined mx-icon-{icon}" aria-hidden="true"></span>    ← Atlas icon set (Atlas_Core.Atlas.{icon})
<span class="mx-icon-filled mx-icon-{icon}" aria-hidden="true"></span>   ← Atlas filled set (Atlas_Core.Atlas_Filled.{icon})
<span class="glyphicon glyphicon-{name}" aria-hidden="true"></span>      ← old glyph icons
<img src="{image}" alt="">                                              ← an image icon
```

The icon names are the `mx-icon-{name}` classes in the compiled theme (`add`, `pencil`, `trash-can`,
`search`, `chevron-down`, …); check the name is there before using it.

## Input widgets and their form group

Studio Pro places the label, the control and the validation message as one widget, which renders
as a form group. The group carries the widget's class list plus a type class.

Vertical (the data view's label width is 0):

```html
<div class="mx-name-{Name} {class} {type class} form-group [has-error] no-columns">
  <label class="control-label" for="{id}" id="{id}-label">{label}</label>   ← only with a label
  {control}
  <div id="{id}-error" class="alert alert-danger mx-validation-message" role="alert">{message}</div>  ← invalid only
</div>
```

Horizontal (label width N):

```html
<div class="mx-name-{Name} {class} {type class} form-group [has-error]">
  <label class="control-label col-sm-{N}" for="{id}" id="{id}-label">{label}</label>
  <div class="col-sm-{12-N} [col-sm-offset-{N} when there is no label]">{control}{validation}</div>
</div>
```

An invalid control also gets `aria-invalid="true" aria-describedby="{id}-error"`.

Read-only shown as text (the data view's or widget's Read-only style = Text) replaces the control
with `<div class="form-control-static">{value, or &nbsp;}</div>`. Read-only as Control keeps the
control with `disabled`.

### Text box (`mx-textbox`)

```html
<input id="{id}" class="form-control" type="text" value="{value}" [maxlength="{n}"] [placeholder="{text}"]
       mask="" autocomplete="on" [disabled] [aria-required="true"]>
```

`type="password"` for a password box. `mask=""` is really there.

### Text area (`mx-textarea`)

```html
<textarea id="{id}" class="form-control mx-textarea-input [mx-textarea-noresize]" [maxlength] [placeholder]
          [disabled] rows="{lines}">{value}</textarea>
<label class="mx-textarea-counter">{counter text}</label>   ← with a max length and counter message
```

`mx-textarea-noresize` unless it grows automatically. The client sets an inline height of
*Number of lines* rows; `rows` approximates it.

### Check box (`mx-checkbox`)

```html
<input type="checkbox" id="{id}" [checked] [disabled]>
```

Label position Default: the label is the group's label as above. Label after the control: the group
gets the extra class `label-after`, has no group label, and the check box is followed by
`<label class="control-label" for="{id}">{label}</label>`.

### Radio buttons (`mx-radiobuttons`, plus `inline` when horizontal)

```html
<div id="{id}" class="mx-radiogroup" aria-labelledby="{id}-label" role="radiogroup">
  <div class="radio">
    <input type="radio" id="{id}_0" name="{id}" value="{key}" [checked] [disabled] [tabindex="-1"]>
    <label for="{id}_0">{caption}</label>
  </div>
  …one per value…
</div>
```

The checked option (or the first, when none is) is tabbable; the others get `tabindex="-1"`.

### Date picker (`mx-datepicker`)

```html
<div class="mx-compound-control">
  <input class="form-control" type="text" value="{formatted date}" placeholder="{format, e.g. mm/dd/yyyy}" id="{id}">
  <button type="button" class="btn mx-button" aria-label="Show date picker" tabindex="-1">
    <span class="mx-icon-filled mx-icon-calendar"></span>
  </button>                                                     ← not in time-only mode
</div>
```

The calendar popup (`div.mx-calendar`) is added to the end of `body` only while open.

### Combo box (pluggable widget; the group gets no type class)

The group is a normal form group (`mx-name-{Name} {class} form-group no-columns`); inside it:

```html
<div class="widget-combobox">
  <div class="widget-combobox-input-container form-control [widget-combobox-input-container-active]" tabindex="-1" id="{id}">
    <div class="widget-combobox-selected-items">
      <input class="widget-combobox-input" placeholder=" " role="combobox" aria-expanded="false" aria-labelledby="{id}-label">
      <div class="widget-combobox-placeholder-text [widget-combobox-placeholder-empty]">
        <span class="widget-combobox-caption-text">{selected caption}</span>
      </div>
    </div>
    <button class="widget-combobox-clear-button" aria-label="Clear selection">…</button>   ← clearable, with a value
    <div class="widget-combobox-down-arrow">
      <span class="widget-combobox-icon-container">
        <svg class="widget-combobox-down-arrow-icon mx-icon-lined mx-icon-chevron-down" width="16" height="16" viewBox="0 0 32 32">
          <path d="M16 23.41L4.29004 11.71L5.71004 10.29L16 20.59L26.29 10.29L27.71 11.71L16 23.41Z"/></svg>
      </span>
    </div>
  </div>
  <div class="widget-combobox-menu [widget-combobox-menu-hidden]">
    <ul class="widget-combobox-menu-list" role="listbox">
      <li class="widget-combobox-item [widget-combobox-item-selected] [widget-combobox-item-highlighted]" role="option" aria-selected="false">{caption}</li>
    </ul>
  </div>
</div>
```

Read-only as text: the container's `form-control` becomes `form-control-static` and the down arrow
goes. The combo box's own styles are in the widget's CSS file
(`deployment/web/widgets/com/mendix/widget/web/combobox/Combobox.css`), not the theme: pass it to
the page builder with `--css`.

## Data view

```html
<div class="mx-dataview mx-name-{Name} {class} form-vertical|form-horizontal" data-focusindex="0">
  <div class="mx-dataview-content">…body…</div>
  <div class="mx-dataview-message"><div><p>{no-object message}</p></div></div>   ← no object only
  <div class="mx-dataview-controls">…footer widgets…</div>                       ← only with a footer
</div>
```

`form-horizontal` when the label width is above 0; its inputs then use the horizontal group.

## List view

```html
<div class="mx-listview mx-name-{Name} {class} [mx-listview-clickable]">
  <ul>
    <li class="mx-name-index-{i}" tabindex="-1|0" [role="button"]>
      <div class="mx-dataview" data-focusindex="0"><div class="mx-dataview-content">…template…</div></div>
    </li>
    <li class="mx-listview-empty"><label>No items found</label></li>          ← empty only
  </ul>
  <button type="button" class="btn mx-button mx-listview-loadMore">
    <span class="mx-icon-filled mx-icon-repeat"></span> Load more...</button>  ← more items than a page
</div>
```

With an on-click action every item is `role="button" tabindex="0"` and the list gets
`mx-listview-clickable`.

## Group box

```html
<div class="mx-groupbox [mx-groupbox-collapsible] [collapsed] mx-name-{Name} {class}" data-focusindex="0">
  <h4 id="{id}_header" class="mx-groupbox-header" [role="button" tabindex="0" aria-expanded="true" aria-controls="{id}_body"]>
    <i class="mx-icon-filled mx-groupbox-collapse-icon mx-icon-substract|mx-icon-add"></i>   ← collapsible only
    {caption}
  </h4>
  <div id="{id}_body" class="mx-groupbox-body" role="region" aria-labelledby="{id}_header">…</div>
</div>
```

Header mode decides the tag (`h1`–`h6`, or `div`). Collapsed shows `mx-icon-add`; expanded,
`mx-icon-substract` (Mendix's spelling).

## Tab container

```html
<div class="mx-tabcontainer mx-name-{Name} {class}">
  <ul class="nav nav-tabs mx-tabcontainer-tabs" role="tablist">
    <li class="active" role="presentation">
      <a href="#" class="mx-name-{TabName}" id="{id}-t0" aria-controls="{id}-p0" role="tab"
         aria-selected="true" data-roving-tabindex="" tabindex="0">{caption}<span class="mx-tabcontainer-badge" style="display: none"></span></a>
    </li>
    <li class="" role="presentation">…tabindex="-1" aria-selected="false"…</li>
  </ul>
  <div class="tab-content mx-tabcontainer-content" data-focusindex="0">
    <div class="tab-pane mx-tabcontainer-pane active" id="{id}-p0" role="tabpanel" aria-labelledby="{id}-t0">…</div>
    <div class="tab-pane mx-tabcontainer-pane" id="{id}-p1" role="tabpanel" aria-labelledby="{id}-t1">…</div>
  </div>
</div>
```

A tab with a badge shows it with `style="display: inline-block"`. A hidden tab has no `li`, and its
pane is empty with `style="display: none"`.

## Navigation list

```html
<ul class="mx-list mx-navigationlist mx-name-{Name} {class}">
  <li class="{item class} mx-navigationlist-item [active]" [role="button"] data-roving-tabindex="" tabindex="0|-1">…item widgets…</li>
</ul>
```

## Static image

```html
<img class="mx-image mx-name-{Name} {class} [img-responsive]" src="{image}" alt="{text}" style="width: 40px">
```

`role="presentation"` instead of `alt` when the image has no alternative text.

## Badge (pluggable widget)

```html
<span class="widget-badge badge mx-name-{Name} {class} [widget-badge-clickable]" [role="button" tabindex="0"]>{value}</span>
```

Type Label gives `label` instead of `badge`. An empty badge really is empty.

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

## Gallery (pluggable widget)

```html
<div class="mx-name-{Name} {class} widget-gallery">
  <div class="widget-gallery-top-bar">…</div>
  <div class="widget-gallery-header">…header widgets / filters…</div>
  <div class="widget-gallery-items widget-gallery-lg-{n} widget-gallery-md-{n} widget-gallery-sm-{n}">
    <div class="widget-gallery-item [widget-gallery-clickable]" role="listitem">…item widgets…</div>
  </div>
  <div class="widget-gallery-footer">…paging…</div>
</div>
```

`-lg-`, `-md-` and `-sm-` are the desktop, tablet and phone column counts.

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

## Not covered here

A widget not on this page (a Marketplace widget, a project's own pluggable widget): read its
`.mjs` under `deployment/web/widgets/` for the class names it renders, and its `.css` there for
its own styles (pass that to the page builder with `--css`). Say in the design's notes that its
markup was read from the widget, not from this page.
