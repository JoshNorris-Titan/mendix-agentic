# Screen baseline: WCAG 2.2 AA and states

Read this when building or reviewing any page, layout or theme change. These are the rules the
Gate 5 reviewer checks on every change that touches a page. The theme carries the parts CSS can
carry; the rest is how pages are built.

## Carried by the theme (do not undo)

| Rule | WCAG | How |
|---|---|---|
| Visible focus ring everywhere | 2.4.7 | `:focus-visible` outline from `--app-focus` (2 px, 2 px offset) in `_base.scss`. Never `outline: none` without the ring. |
| Focus not hidden by the sticky header | 2.4.11 | `html { scroll-padding-top: header height + 16px }`, read from `--app-header-height`. A new sticky element updates that token. |
| Reduced motion | 2.3.3 (AAA; adopted) | One global `prefers-reduced-motion: reduce` guard, last in `_base.scss`. No animation is essential. |
| Forced colours | 1.4.11 (in Windows high contrast) | `forced-colors: active` block keeps control borders and the ring in system colours. |
| Text contrast 4.5:1, controls and ring 3:1 | 1.4.3, 1.4.11 | Purpose tokens with `@contrast` lines; `check-theme.mjs` fails a drop. |
| 24 px targets | 2.5.8 | Buttons, link buttons, check boxes, radios and menu items have `min-height` from `--app-target` or `--app-control-height`. |
| Reflow at 320 px | 1.4.10 | Flex/grid utilities wrap; `app-row-md` stacks on phones; wide grid tables sit in an `app-table-scroll` container that scrolls, never the page. |

## Built into every page

- **A meaningful page title.** Every page's *Title* names the screen ("Orders", "Edit order"),
  never the default or the app name alone. It becomes the browser tab title.
- **One H1**, then headings in order: a Text or Container with heading render mode.
- **Landmarks** come from the layout (header, nav, main). Page sections use `Section` or
  `Aside` render modes where they are real regions; do not add a second `Main`.
- **Every input has a visible label** (its caption), never a placeholder alone. A group of radios
  or check boxes has a caption too.
- **Required fields are validated on submit**, by the `ACT_`/`VAL_` flow, not on every keystroke.
  The message names the field and what to do ("Enter the order date"), and appears on the field
  (validation feedback) or in the page's `cntError`.
- **Status is never colour alone.** A status badge carries its word; an error state carries a
  title line.
- **Icon-only buttons have a tooltip**: the client uses it as the button's accessible name
  (`widget-dom.md`).
- **A clickable row also has a real button or link in it.** A container with an on-click is
  keyboard-reachable (Enter and Space), but a button gives it a name.
- **Language of the page** is the app's default language: `login.html` and any custom
  `index.html` carry `lang`; see `setup-choices.md`.

## Empty, loading and error states

Each has a class in `_states.scss`; pages never leave these to browser defaults.

| State | Rule | Build |
|---|---|---|
| Empty | Every list shows a written message and, where sensible, the first action. | Container `cnt<Thing>Empty`, classes `app-state app-state-empty`, visible when the holder's `TotalCount = 0`. The list view's own "No items found" is hidden by the theme. |
| Loading | Any action over about a second shows progress. | The microflow's progress bar: `NonBlocking` for lists, `Blocking` for commits. A region that loads on its own: `app-state app-state-loading` with a sentence. No hand-made spinners elsewhere. |
| Error | Every error names the field and how to fix it. | Field: validation feedback. Page: `cntError` with `app-state app-state-error`, bound to the holder's error text, with an `app-state-title` line. Never a silent failure. |
| Success | A save that keeps the page open confirms it. | `app-state app-state-success`, or close the page. |

## What the mirror and Gate 6 check

The look in the running app (Gate 6) opens each changed screen per affected role: tab through
it (ring visible, nothing hidden under the header, skip link first), check the title, and zoom
to 200 %.
Automated scanning is not adopted yet (see the undecided review items).
