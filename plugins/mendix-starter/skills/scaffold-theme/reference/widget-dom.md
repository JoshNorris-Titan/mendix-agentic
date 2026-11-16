# Widget to browser: what the CSS actually sees

**Stamped: Mendix 11.15.0, read 2026-10-22.** Read this before writing a selector for a widget,
and whenever a class on a widget does not seem to reach the element you expected.

**Source.** The core-widget shapes below were read from the Mendix client's own widget code:
`C:\Program Files\Mendix\<version>\modeler\tools\node\node_modules\mendix\widgets\web\*.js`.
The files are small and the DOM is legible in their `jsx("tag", {className: …})` calls.
Marketplace widgets are read from the app's `deployment/web/widgets/**` after a build.
Facts not read from that code are marked with where they came from.

**Recheck after any Studio Pro upgrade:**

```
node "${CLAUDE_PLUGIN_ROOT}/skills/scaffold-theme/scripts/check-widget-dom.mjs" <new version>
```

It compares a hash of each widget file's element tags and string literals with
`widget-dom-snapshot.json` (11.15.0). `PASS` means the shapes below still hold. `WARN` lists the
widgets that changed (by name only): open those files, update the sections below, change the stamp, then rerun
with `--write` to take a new snapshot. Between 11.12.2 and 11.15.0 only ScrollContainer changed
(its sidebar listens on `keydown` instead of `keyup`); no DOM shape changed.

## 1. Rules for every widget

1. **Every widget gets `mx-name-{name}`**, followed by its *Class* property. Several widgets put
   their own base classes first (`mx-text`, `mx-dataview`, `btn mx-button`, `mx-listview`,
   `mx-tabcontainer`), and FormGroup appends `form-group`. Never depend on class order in CSS or
   tests; compare classes as sets. Select on `.mx-name-*` or the project's own classes.
2. **Style becomes a `style=""` attribute** on the element that gets the class. The starter keeps
   *Style* empty.
3. **Dynamic classes are appended at runtime** to the same class list. Reading only the static
   *Class* field misses them; status looks always arrive this way.
4. **Hidden means absent.** A visibility condition renders `visible ? children : null`: a hidden
   widget is not in the DOM at all, so `:nth-child`, `+`, `~` and `:has()` see only visible
   widgets. Exception: a hidden tab loses its header `<li>` but its pane stays, with
   `display: none`.
5. **Empty text is not empty.** Captions go through `InlineText`, which renders an empty caption
   as one U+00A0 no-break space (confirmed byte-level in 11.15.0). `:empty` never matches a Text
   or Label widget. A FormGroup label and a tab caption render their value directly, so an empty
   one is `:empty`.
6. **Snippet calls vanish** (`Fragment`): their widgets are inlined with no wrapper. The starter
   uses no snippets, but Marketplace pages do.
7. **Role-gated buttons** are often gated by the security of the action they run, not by a
   visibility setting on the button, so `pg_read_page` does not show the rule.

## 2. Transparent widgets: one element, only your classes

| Widget | HTML |
|---|---|
| Container | `<{renderMode} class="mx-name-X {class}">…</{renderMode}>` |
| Text | `<{renderMode} class="mx-text mx-name-X {class}">{caption}</{renderMode}>` |
| Label | `<label class="mx-name-X {class}">{caption}</label>` |
| Title (page title widget) | `<{renderMode} class="mx-title mx-name-X {class}">` |
| Visibility condition | nothing: the child, or no DOM |

- **Container adds no class of its own**, which is why it is the layout primitive. Its render
  mode can be `div`, `span`, `p`, `h1`–`h6`, or a landmark (`main`, `nav`, `header`, `footer`,
  `section`, `aside`).
- **Container with an on-click action** gets `role="button"` and `tabindex="0"` (or its *Tab
  index*) and runs the action on Enter and Space when the container itself has focus (11.15.0
  code). So it is keyboard-reachable; still prefer a real button inside it, which also gives
  screen readers a name.
- **Text adds `mx-text`; Container does not.** A heading built as a Text is `h1.mx-text`, one
  built as a Container is a bare `h1`.
- A container can be marked `aria-hidden="true"` (*Screen reader hidden*).

## 3. Fixed-structure widgets

These are atomic in Studio Pro: label, control and message cannot be placed separately.

### Inputs: the class goes on the wrapper, not the input

Every input sits in a FormGroup. **The *Class* you type on a TextBox lands on the wrapper
`div`**; the `<input>` only ever gets `form-control`. The compiler adds a type class beside yours
(`mx-textbox`, `mx-textarea`, `mx-checkbox`, `mx-radiobuttons`, `mx-datepicker`,
`mx-filemanager`; Combobox adds none).

Vertical (label above):

```html
<div class="mx-name-inpEmail mx-textbox {class} form-group no-columns [has-error]">
  <label class="control-label" for="{id}" id="{id}-label">Email</label>
  <input id="{id}" class="form-control" type="text">
  <div id="{id}-error" class="alert alert-danger mx-validation-message" role="alert">…</div>  ← only when invalid
</div>
```

Horizontal (label beside, *Label width* N): the label gets `col-sm-{N}` and the control is wrapped
in `<div class="col-sm-{12-N}">`; no `no-columns`. These column classes are Bootstrap's, which
stays on. The starter uses vertical forms.

- No caption: no `<label>` (horizontal adds `col-sm-offset-{N}` to the inner div). The starter
  always gives a caption (WCAG: every input labelled).
- Read-only with *Read-only style: Text* swaps the control for `<div class="form-control-static">`;
  with *Control* it is the same control, `disabled`.
- **Form orientation belongs to the data view**, which gets `form-vertical` or `form-horizontal`;
  each FormGroup inside takes its orientation from it.

| Control | Markup in place of the `<input>` |
|---|---|
| TextArea | `<textarea class="form-control mx-textarea-input">` (+ a counter label when set) |
| CheckBox | `<input type="checkbox">`, then its own `<label class="control-label">` if captioned |
| RadioButtonGroup | `div.mx-radiogroup[role=radiogroup]` › per option `div.radio` › `input[type=radio]` + `label` |
| DatePicker | `div.mx-compound-control` › `input.form-control` + `button.btn.mx-button` (calendar icon) + the calendar popup when open |
| Combobox | its own tree under `.widget-combobox` (section 4) |

### ActionButton

Render type Button:

```html
<button type="button" class="btn mx-button mx-name-btnSave {class} btn-{style}" title="{tooltip}">
  <span class="mx-icon-… " aria-hidden="true"></span> Save
</button>
```

Render type Link: `<a class="mx-link mx-name-X {class}" href="#">…</a>`.

- There is always a literal space between icon and caption.
- *Button style* is ignored on a link.
- **An icon-only button takes its accessible name from its tooltip** (`aria-label` = tooltip when
  the caption is empty; 11.15.0 code). Every icon-only button needs a tooltip.
- `disabled` is set when the action cannot run; `aria-disabled` appears while a
  disable-during-execution action runs.
- Icons: icon font → `<span class="mx-icon-… " aria-hidden="true">`; glyphicon →
  `<span class="glyphicon glyphicon-X">`; image → `<img alt="">`.

### DataView

```html
<div class="mx-dataview mx-name-dvX [form-vertical|form-horizontal] {class}">
  <div class="mx-dataview-content">…</div>
  <div class="mx-dataview-message">…</div>   ← only when there is no object
  <div class="mx-dataview-controls">…</div>  ← only with a footer
</div>
```

In a fixed-height parent (a popup), the client writes inline `height`/`overflow` on
`.mx-dataview-content` from JavaScript.

### ListView

```html
<div class="mx-listview mx-name-lstX {class} [mx-listview-clickable]">
  <div class="mx-listview-searchbar">…</div>            ← only with search on
  <ul>
    <li class="mx-name-index-0 [selected]">
      <div class="mx-dataview"><div class="mx-dataview-content">…item…</div></div>
    </li>
    <li class="mx-listview-empty"><label>…</label></li>  ← only when empty
  </ul>
  <button class="btn mx-button mx-listview-loadMore">…</button>   ← only when paged by the widget
</div>
```

Every item is a data view inside an `li`, so a rule on `.mx-dataview` hits every list item. The
starter pages in the database and never shows "Load more" (authoring `grid-tables.md`).

### TabContainer

```html
<div class="mx-tabcontainer mx-name-tabs {class}">
  <ul class="nav nav-tabs mx-tabcontainer-tabs" role="tablist">
    <li class="[active]" role="presentation">
      <a class="mx-name-{tab}" role="tab" aria-selected="true">Caption <span class="mx-tabcontainer-badge">…</span></a>
    </li>
  </ul>
  <div class="tab-content mx-tabcontainer-content">
    <div class="tab-pane mx-tabcontainer-pane [active]" role="tabpanel">…</div>
  </div>
</div>
```

### Navigation widgets (in layouts)

| Widget | Root and vocabulary |
|---|---|
| Menu bar | `div.navbar.navbar-default.mx-navbar.{class}` › `ul.nav.navbar-nav[role=menu]` › `li.mx-navbar-item[role=none]` (+ `dropdown`, `active`, `open`) › anchor; submenu `ul.dropdown-menu.mx-navbar-submenu` › `li.mx-navbar-subitem` |
| Navigation tree | `.mx-navigationtree` › `.navbar-inner` › `ul[role=menu]` › items with `active`, `mx-navigationtree-has-items` |
| Simple menu bar | `.mx-menubar` › `ul.nav.nav-pills.mx-menubar-list[role=menu]` › `li.mx-menubar-item` |
| Header | `div.mx-header.{class}` › `.mx-header-center`, `.mx-header-left`, `.mx-header-right` |
| Scroll container | `.mx-scrollcontainer…` regions; the starter does not use it |

## 4. Composite widgets: the widget owns its internals

The model controls only the root and its classes. Style them from a DOM capture of the running
app, against the widget's own stylesheet.

| Widget | Root / vocabulary |
|---|---|
| Combobox | `.widget-combobox` › `-input`, `-down-arrow`, `-clear-button`, `-selected-items`, `-item`, `-placeholder…` |
| Gallery | `.widget-gallery` › `-top-bar`, `-header`, `-items`, `-item`, `-footer` |
| Data grid 2 | `.widget-datagrid` › `-top-bar`, `-grid`, … (the starter does not use it) |
| Tooltip | `.widget-tooltip-trigger` + `.widget-tooltip-content` + `.widget-tooltip-arrow-{side}` |

## 5. Around the page

- **Two stylesheets, in this order:** pluggable widgets' own CSS (`dist/widgets.css`) before
  `theme.compiled.css`. So the theme wins ties with a widget's own rules on source order. (Read
  from the 11.12.2 client bundle; unverified on 11.15.)
- **Popups are wrapped by the runtime, not the layout:**
  `.modal-dialog.mx-window.mx-window-active` with inline size and position ›
  `.mx-window-header` (title, close) + `.mx-window-body` › `.mx-page`, plus a sibling
  `.mx-underlay`. Popup size is not in `pg_read_page` output. (11.12.2; unverified on 11.15.)
- **`.mx-page` carries the layout's classes**, so a rule can target pages by layout. (11.12.2;
  unverified on 11.15.)
- **The browser tab title** is the page's *Title* (with the app title), so every page needs a
  meaningful title (WCAG 2.4.2).

## 6. When this file and the code disagree

The code wins. Run the check, read the changed widget's file, and fix this file.
