# Pages

Read this when you are about to read, create or change a page through the Studio Pro connection:
adding a section, wiring a button, showing or hiding part of a page, or building a new page. Tables
have their own chapter (`grid-tables.md`), styling has `styling.md`, menus have `navigation.md`.

## Mechanics: read Studio Pro's `page-gen-common` skill first

`pg_read_page` and `pg_patch_page` both say "read page-gen-common skill first". On 11.15 there is no
`read_skill` tool, and the skill is not a handler either (`query_handlers` lists none). It is a file:
`read_file /skills/page-gen-common/SKILL.md`, then `references/common-objects.md` (always) and
whichever of `widgets.md`, `data-sources.md`, `actions.md` the change needs, under the same folder.
Confirmed on 11.15.0, 2026-10-22. That skill owns the payload rules: `$Type` on every object, the
null rules, `ct:`/`t:` shorthand, qualified parameter names. This chapter does not repeat them.

## Where Mendix's skill and the starter disagree

The starter wins every time. Mendix's skill is written for Atlas apps. One exception: in
standard Mendix mode (`standardMendixMode: true`, next section) Mendix's skill wins on which widget
to use.

| Mendix's skill says | The starter does |
| --- | --- |
| Design properties first, then classes | Never design properties. `designProperties` stays `{}`; classes come from the project's theme module. |
| Layout grid rows and columns; list/form/master-detail patterns built on it | Never a layout grid, group box or table widget. Layout is `Pages$DivContainer` with flexbox or grid classes. |
| Data grid 2 list pattern, cards toggle | Hand-built CSS-grid table with server-side paging (`grid-tables.md`). |
| `Atlas_Core.Atlas_Default` / `PopupLayout`; Atlas icons | The project's own layouts; no Atlas layouts, templates, building blocks or icons. |
| Save/Cancel buttons in the form footer | No default Save. Data changes go through an `ACT_` microflow button. |
| Names like `layoutGrid1`, `actionButton1` | A meaningful explicit name on every widget (below). |
| Add a menu item for every new page; auto-rewrite a placeholder home page | Only what the approved plan names. Never touch navigation or the home page on your own. |
| Ask before styling | Same, but the answer is already fixed: theme module classes, never inline `style`. |

## Standard Mendix mode

A project that sets `"standardMendixMode": true` in `.claude/mendix-project.json` builds with
Mendix's own widgets (session start says so; `node <suite>/lib/settings.mjs standardMendixMode`
prints it). It is off by default, and with it off nothing here applies: the table above stands.

With it on, **for which widget to use, Mendix's skill wins.** The widget rows of the table above
(layout grid, group box, table widget, the Data grid 2 list pattern) give way, in a starter-style
project too. Follow Studio Pro's own `page-gen-common` recipe for each:

| Need | Standard Mendix mode: follow | Default (mode off) |
| --- | --- | --- |
| A table or list of records: an overview, a report, child rows | **Data grid 2**, as `page-gen-common`'s `references/datagrid.md` builds it (columns, filters, sorting and paging from the grid itself) | Hand-built CSS-grid table with a holder and server-side paging (`grid-tables.md`) |
| List, form and master-detail pages | `references/patterns.md` | Containers and the project's classes |
| Rows and columns of a page | **Layout grid** (`references/widgets.md`) | `Pages$DivContainer` with flex or grid classes |
| Fields grouped under a heading | **Group box** | A container with a heading |
| Choosing a value or a related object | **Combo box** and the other inputs in `references/widgets.md` | The same inputs, laid out with containers |
| Tabs, lists of cards, anything else a stock or Marketplace widget the app has already does | That widget (`/pagegen/customWidgetsVFS/**` for its schema) | What the project's rules say |

What the mode does not change, because it is not about which widget:

- **Styling** stays the project's rule: in a starter-style project, classes from the theme module
  and never design properties or Atlas classes. Inside a Data grid 2 that matters: a class on a
  widget in a column persists, a design property can't be written there at all.
- **The Data grid 2 styling checks run in both modes**: the list before a write, the report after
  it, and `page-guard.mjs revert` naming what Josh must set by hand (*Pages with a Data grid 2*,
  below).
- Naming every widget, data changes through `ACT_` buttons, holders for filters a grid doesn't
  have itself, navigation only as the plan names it, and the accessibility baseline.
- Adding a Marketplace widget the app doesn't have yet is a Marketplace module change: the plan
  names it, at the risk-surface review tier.
- Existing pages keep the widgets they have unless the plan changes them; a hand-built table is
  not rebuilt as a Data grid 2 just because the mode is on.

## Reading a page

- `depth` counts every level, arrays and leaf values included, so the default 4 shows little more
  than the first content slot (seen on 11.15.0). Read the root once at depth 3-4, then pass all the
  `paths` you need in one call with a higher depth. Never re-read from the root to go deeper.
- Anything shown as `"..."` is unread, not empty.
- There is no search across pages. To find a widget name in other pages, list pages per writable
  module (`ped_find_document`, `Pages$Page`) and read each one.
- Layouts cannot be read up to 11.15: `ped_*` answers "No API registered for unit type 'Pages$Layout'"
  (11.15.0). `ped_read_document` reads one on 11.16.0 and 11.16.1, a script from 11.17. Up to 11.15, take the layout name and its slot names from an existing page that uses it.

## Creating a page

1. `ped_find_document` for `Pages$Page` in the module; if it exists, patch it instead.
2. One `pg_patch_page` call with `{"op":"replace","path":"","value":{<full LightPage>}}`. Up to 11.15 its `title` is a bare text; from 11.16 a
   `Texts$Text` with its `translations`. The same call on a page that is there replaces it whole: *A page's title and its languages*, below.
3. `ped_check_errors` filtered to that page; one fix, then stop and report.

Traps: every `appearance` needs `"$Type":"Pages$Appearance"` even though the tool schema shows only
`class`/`style` (seen on 11.12.2; page-gen-common now says the same). The open-a-page action is
`Pages$PageClientAction`. There is no folder parameter, so a new page lands at the module root and
Josh moves it (seen on 11.12.2; re-check). `"widgets":[]` is rejected: a container needs a child.

## Patching a page

Read the part you will change, then send targeted operations. Paths must point at existing
elements; append with `/-`; never replace a whole array. **One add or one remove per array per
call**, then re-read: several removes on one array in one call delete the wrong elements, and
several adds land reversed (`tested-limits.md`). Replace operations at different indexes of one
array are fine together.

**The suite keeps the before-value for you.** Ctrl+Z in Studio Pro does not undo a connection
write, so before every `pg_patch_page`, every `ped_update_document` on a page, and every script that updates or deletes a page (11.17 and later), the page is read and kept in
`.claude/state/pages/<Module.Page>/`, with who could see each widget in the last build. After the
write the page is compared with it, and you are told what was lost that `ped_check_errors` can't
see:

| Finding | Means |
|---|---|
| `LOST` | a named widget is gone (and what it ran) |
| `CAPTION` | a caption, text, header or placeholder is gone or changed, or the expression a text's `{1}` shows |
| `BINDING` | a widget no longer shows or reads an attribute or entity (a grid's columns count as the grid's; so does an attribute a text's `{1}` shows) |
| `ACTION` | a button's action changed (who can see it follows the action's security, so it may have changed), or a field's on-change, on-enter or on-leave action (or another event) changed or went |
| `VISIBILITY` | a widget's own visibility roles or condition changed |
| `EDITABLE` | when a field or data view can be edited changed (always, never, or the condition) |
| `ORDER` | named siblings changed order, or a widget moved to another parent |
| `STYLE` | a class or design property is gone or changed |
| `PAGE` | one of the page's own settings changed: name, address, pop-up size, class, `excluded`, what closing the pop-up does |
| `GRID-STYLE` | a design property inside a Data grid 2 is gone; only Josh can set it back, by hand |

Each finding must be what the change meant; anything else is damage to repair before going on.
Additions are the edit itself and aren't reported. To put a page back, run
`scripts/page-guard.mjs revert <record>` and send what it prints (from a shell, save it to a
file and use `mcp-call.mjs <port> pg_patch_page @<file>`), then
`page-guard.mjs check <Module.Page> <record>`. It reads the page now and puts back only the parts
that changed, each at its own path, with at most one add or remove per array (more, and the
object that owns the array is replaced) (proven exact on 11.12.6); `--root`, or a page it
can't read, gives a root replace from the record (proven byte-exact on 11.12.6 and 11.12.2).
If the page changed again since that write, it lists those changes and prints no call; `--over-later-changes` puts the record back over them.
The page's own title, layout, parameters and settings are checked too (kind `PAGE`).

**Pages with a Data grid 2.** A design property on a widget inside the grid can't be written over
the connection: `pg_patch_page` says `patched successfully` and saves nothing (11.12.2 and
11.12.6). And a write anywhere else on the page strips the ones in column content: WebCoQuote
lost them on 11.12.2 (2026-10-15), and adding one widget outside the grid stripped a hand-set one
on 11.12.6 (2026-11-03). On 11.12.6 every write strips them, even a no-op one, and so does an
undo: a targeted one as much as a root replace. `page-guard.mjs revert` lists them. The toolbar's and empty message's survived the same kind of write
(11.12.2). Before writing such a page you're told which exist; after, which are gone. Put the
gone ones in the build report for Josh, with page, widget and value. If a widget in a column
needs styling the project owns, a class (`appearance/class`) does persist there.

**`ped_update_document` keeps them (11.12.2, 11.12.6, 11.15.0, 11.16.1; SPB-308).** For a small change to such a page (pop-up size,
address, roles, documentation, a class, words at `…/translations/0/text`), use it instead of `pg_patch_page`: it changes only the value named, and the
grid's design properties stay. **Which language index `0` is** isn't always the same (on the test apps `en_US` in a page
title, `nl_NL` in a text of another page): `ped_read_document` with the path `…/translations/0` answers with its `languageCode`. `pg_read_page` names a widget text's languages too, but
up to 11.15 gives a page title as one bare text.
Watching these writes, and up to 11.16 a `pg_patch_page` too, takes about 2 s for each on a page (`tested-limits.md`).

**A page's title and its languages (SPB-318).** A title holds one text per language, and Studio Pro drops them with no error:

- **Up to 11.15 any `pg_patch_page` leaves the title in `en_US` only**, one that changes a widget's class too, since it knows the title as one bare text. It can't
  be avoided with that tool. You're told before the write which languages go; the check after it prints the `ped_update_document` calls that put them back; new words you gave the title stay.
  Send those last: the next `pg_patch_page` on the page takes them again. For a small change use `ped_update_document`, which keeps them.
- **From 11.16** `pg_patch_page` keeps them, unless the value for `/title`, or for the whole page, leaves one out. Give the title as `pg_read_page` has it now: one from an older read leaves out a language added since.
- **`/title` whole with `ped_update_document`** keeps one language, and given `translations` no text at all. **A script's `:title (Texts$Text "…")`** (11.17 up) keeps one.

A write whose value would drop a language is refused with the languages named; up to 11.15 so is a `pg_patch_page` title that isn't a bare text, on a new page too, which would
read "[object Object]". The one exception is a call `page-guard.mjs revert` printed, sent as printed within an hour: it passes, and you're told which language goes. After the hour, run `revert` again. Set one language's text at its own path: `/title/translations/<n>/text` (`/1` in 11.18's pairs), or in a script
`(set (id "<the translation's id>") :text "…")`, its id from `(read (Pages$Page M.P :depth 5))`. Add one with `add` at `/title/translations`; remove one by its number.
**A script's ids:** the title's ids are read just before the write, so a translation removed or emptied by its id is named, and one given another language is refused.
When they can't be read, you're told to look at the title afterwards. A new text whose language can't be told from the script counts as `en_US`; the check after the write reports what it did.
**A call sent from a shell** (`mcp-call.mjs`) passes none of these checks: nothing is said, kept or compared.

These writes are kept, compared and in `role-visibility.mjs check` like any other page write. `page-guard.mjs revert` prints the page's own settings (address, documentation,
pop-up size, roles, class, a title's languages) as `ped_update_document` calls and the rest as one `pg_patch_page` call. When it says to run it again after that call, do:
up to 11.15 the call takes the title's languages, and a page it makes anew has none of its own settings. The call also strips a grid's column styling: on such a page
put a changed value back with `ped_update_document` at the path you wrote it to instead (the record holds the operations). A path that neither the check nor the put-back can see, such as
`/appearance/designProperties`, is named by both: look at it yourself. **Before you change a page's roles**, run
`role-visibility.mjs snapshot <file>` with no page named, and `compare <file>` once the app has run on the change: they decide who sees the buttons that open the page,
which are on other pages, and `check` looks only at the pages written. What each version takes: `tested-limits.md`, *Changing a page with `ped_update_document`*.

**Who can see a button** is checked once Josh has saved and run the app (QA):
`scripts/role-visibility.mjs check` compares each written page's gates in the build before the
write with the build now.

Example: add a named section inside a data view whose object is the page's holder. The section
shows only in edit mode.

```json
{"moduleName":"Orders","pageName":"Order_Detail","patches":[
 {"op":"add","path":"/widgets/0/widgets/0/widgets/-","value":
  {"$Type":"Pages$DivContainer","name":"cntEditActions","renderMode":"Div","tabIndex":0,
   "screenReaderHidden":false,
   "appearance":{"$Type":"Pages$Appearance","class":"app-row app-gap-2","style":"",
                 "dynamicClasses":"","designProperties":{}},
   "conditionalVisibilitySettings":{"$Type":"Pages$ConditionalVisibilitySettings",
     "expression":"$currentObject/Mode = Orders.ENUM_DetailMode.Edit",
     "conditions":[],"moduleRoles":[],"ignoreSecurity":false},
   "widgets":[{"$Type":"Pages$DynamicText","name":"txtEditHint","renderMode":"Text",
     "appearance":{"$Type":"Pages$Appearance","class":"","style":"","dynamicClasses":"",
                   "designProperties":{}},
     "ct:content":"Changes are saved when you press Save order."}]}}]}
```

## Naming every widget

Auto names (`container12`, `textBox6`) renumber as pages change, and CSS, tests and tooling select
on `.mx-name-<name>`. Give every widget an explicit name, unique on the page, with a type prefix:
`cnt` container, `txt` dynamic text, `lbl` label text, `inp` input, `btn` button, `dv` data view,
`lst` list view, `hdr`/`cell` table header and cell. Renaming an existing widget is a change in its
own right: check CSS, listen targets and `shared_` copies first.

## One page, several scenarios, no snippets

Snippets cannot be read or written over the connection ("Unknown document type", 11.15.0), so the
starter has none. When two scenarios need nearly the same screen, build one page and switch the
differences with conditional visibility on a holder attribute (mode, role flag, step). Prefer an
`expression` on the holder over role-based visibility when the rule is about state; use module roles
only when the rule really is "who you are".

**`shared_` sections.** If a section genuinely has to be copied to another page, every copy's outer
container gets the same name with a `shared_` prefix (`shared_ApprovalSummary`). Before editing any
`shared_` container, find its other copies (read every page, as above), list them, and ask Josh
whether to change them too. No register, no checker.

## Holder objects

A page that filters, sorts, pages or switches modes gets a non-persistent holder entity named
`…Selection` or `…Helper`. The opening `ACT_` flow (or a `DS_` microflow source on the outer data
view) creates it; filters, sort column and direction, offset, page size, total count, mode and error
text are its attributes. Widgets bind to it, and data sources read it. Page local variables
(primitive only) are fine for purely visual toggles that no flow reads.

Paging uses `Offset` and `TotalCount`, never a page number (`grid-tables.md`). Attributes only
flows set (`Offset`, `PageSize`, `TotalCount`, mode) are `ReadOnly` for the role, so a `DS_` flow
that writes them runs with entity access off (`grid-tables.md` says why).

## Buttons call ACT_ flows

Every button that changes data is a `Pages$MicroflowClientAction` calling an `ACT_` microflow; no
`SaveChangesClientAction`, `CancelChangesClientAction` or `DeleteClientAction` defaults. Read the
microflow first and copy each parameter's `$QualifiedName` into the mapping. Keep
`disabledDuringExecution: true`. The ACT_ flow validates, commits, and closes or refreshes.

**Map a page's object to a flow parameter with `expression: "$currentObject"`.** Pointing the
mapping at the data view (`variable: {"widget": "dvAccount"}`) is accepted by the write but gives
"arguments … need to be refreshed" in the error check (seen on 11.15.0, Ameristar Orion X, on three
pages). `$currentObject` is the object of the nearest enclosing data view or list view, so the same
form works for buttons, a list view's `DS_` source inside the holder's data view, and row buttons:

```json
"parameterMappings":[{"$Type":"Pages$MicroflowParameterMapping",
  "parameter":"Core.ACT_Account_Create.AccountForm","expression":"$currentObject"}]
```

## Empty, loading and error states

- **Empty:** a named container (`cntEmptyOrders`) with a sentence and, where sensible, the first
  action; visible when the holder's `TotalCount = 0`. A list never just renders nothing.
- **Loading:** use the microflow settings' `progressBar` (`NonBlocking` for lists, `Blocking` for
  commits that must not be clicked twice). No hand-made spinners.
- **Error:** the ACT_ flow writes the message to the holder's error attribute or uses validation
  feedback on the field; a `cntError` container shows it. Never let a flow fail silently.

## Accessibility (WCAG 2.2 AA baseline)

- Landmarks and structure: `DivContainer.renderMode` offers `Main`, `Nav`, `Header`, `Footer`,
  `Section`, `Aside`; use them for the page's real regions. One `H1` per page through a dynamic
  text heading render mode, then headings in order.
- Every input has a visible label (its label template), not just a placeholder.
- An icon-only button gets a tooltip and a text alternative; never rely on colour alone for status.
- A clickable row also carries a real button or link in the row, so keyboard users can reach it
  (on 11.15 a container with an on-click does get `role="button"`, a tab stop and Enter/Space,
  but a real button keeps the row's action obvious).
- Focus outlines stay visible; contrast comes from the theme's tokens, checked at 4.5:1 for text.
