# Atlas: installed, switched off, bridged

Read this when setting up the theme, after an Atlas Core or Marketplace update, or when a
Marketplace widget looks wrong. The never-list says: no Atlas classes, design properties,
building blocks, page templates or layouts. This chapter is how the app keeps Atlas installed
without using it.

## Why Atlas cannot simply be removed

- Mendix marks Atlas Core as required.
- The theme does not compile without Bootstrap 3 and the client's base styles, which Atlas Core
  carries (its `$exclude-bootstrap` and `$exclude-mxui` switches).
- Marketplace modules that style themselves import `theme/web/custom-variables.scss` and read
  Atlas names, both as Sass variables at compile time and as CSS custom properties at runtime.

## The four files (paths as the connection sees them, 11.15.0)

| File | Holds | Starter template |
|---|---|---|
| `/theme/web/exclusion-variables.scss` | Atlas's switches. Project-owned; Atlas updates leave it alone | `templates/theme/web/exclusion-variables.scss` |
| `/theme/web/custom-variables.scss` | Atlas Sass names from the theme's palette, then Atlas's own `_variables` import, last | `templates/theme/web/custom-variables.scss` |
| `/theme/web/main.scss` | Imports `custom-variables` only. A fresh 11.15 app also imports `theme-dark` and `theme-neutral`; the starter drops both (light only) | `templates/theme/web/main.scss` |
| `/theme/themesource/<theme>/web/_atlas-bridge.scss` | The Atlas CSS custom properties, pointed at the tokens | `templates/themesource/web/_atlas-bridge.scss` |

Atlas reads them in this order (from `atlas_core/web/main.scss`, 11.15.0):
`_exclusion-variables-defaults` → the project's `exclusion-variables` →
`_generated-exclusion-variables` → `themes/theme-default` → the project's `custom-variables` →
Atlas `variables`. Studio Pro compiles one entry file (`deployment/sass/main.scss`) that `@use`s
`custom-variables`, then every module in theme module order, then `theme/web/main.scss`.

## The switches

- The full list is Atlas's own `atlas_core/web/_exclusion-variables-defaults.scss`: 79 switches
  on Atlas Core as shipped with 11.15.0. A fresh app's project file lists 77 that do not match:
  it lacks six Atlas reads (`card`, `focus-ring`, `check-box-radio-button`,
  `demo-user-switcher`, `div-container`, `tooltip`, which then stay false) and carries four
  Atlas no longer reads (`gallery`, `gallery-helpers`, `tree-node`, `tree-node-helpers`). The
  starter's file is generated from Atlas's own list, so it matches exactly.
- **Every optional switch is `true`.** Three stay `false` and are never flipped: `bootstrap`,
  `mxui` (the theme does not compile without them) and `base` (global base rules, `.sr-only`).
- **Modern client:** `$use-modern-client` is written by Studio Pro into
  `atlas_core/web/_generated-exclusion-variables.scss` (`true` when the React client is on) and
  imported after the project's file, so it always wins. The starter's file sets it too, for the
  record; the check reads the generated file.
- **Compiles:** a copy of the POC's theme with every optional switch on, the starter's
  `custom-variables`, and the theme module last compiled cleanly with Studio Pro 11.15.0's own
  Sass (2026-10-22). Stylesheet 958 KB → 595 KB; Atlas's login, layout, spacing and widget rules
  gone; Data Widgets' own rules unchanged. Not yet run in Studio Pro itself (unverified on 11.15).
- **What the switches cost:** every widget whose Atlas styling is off falls back to Bootstrap 3
  and the client base. The theme's `_controls.scss` re-points buttons, inputs, validation,
  check boxes, radio buttons, tabs, the list view, the menu bar and popups at the tokens. A
  widget not in that list that a page starts using needs its own block there.
- **Atlas Web Content** is not governed by these switches: if it is installed its stylesheet still
  compiles. The editor exclude (below) hides its building blocks and classes; removing the module
  is a separate decision.

## Hiding Atlas from the editor

`themesource/<theme>/settings.json` carries Mendix's module-level `excludes`: Atlas Core
`layouts`, `pageTemplates`, `buildingBlocks`, `designProperties`; Atlas Web Content all of those
plus `styling`. Existing pages keep working; Studio Pro stops offering them for new work. Mendix
warns that excluding Atlas Core elements can cause consistency errors, which is why Atlas Core's
`styling` (its CSS classes) is not excluded. Whether Studio Pro honours the excludes from the
theme module's own `settings.json` on 11.15 is unverified: the next time Josh adds a page, the
dialog should offer no Atlas layouts or templates. It is not a setup check.

## Variables Marketplace modules read

Found on the POC (11.15.0, 2026-10-22) by reading `/theme/themesource/*/web/*.scss`:

| Module | Reads |
|---|---|
| Data Widgets | CSS: `--brand-primary` (29 uses), `--spacing-small/-smaller/-medium/-large/-larger/-smallest`, `--bg-color-secondary`, `--grid-border-color`, `--gray-lighter`, `--link-color`, `--header-text-color`, `--grid-bg-hover`, `--grid-bg-striped`, `--form-input-border-color`, `--border-color-default`, `--bg-color`, `--color-primary-lighter`, `--color-primary-light`, `--brand-primary-50`, `--gray`, `--gray-50`, `--gray-dark`, `--gray-darker`, `--font-size-small`, its own `--wdf-*`. Sass fallbacks for each from its own `variables.scss`, plus Atlas's `$gray-lighter`, `$screen-md`, `$screen-lg`, `$color-primary-light`. |
| Feedback | Sass: `$border-radius-default`, `$spacing-*`, `$gutter-size`, `$brand-primary`, `$btn-primary-*`, `$btn-default-color`, `$border-color-default`, `$bg-color-secondary`, `$gray*`, `$font-size-small`, `$m-header-title-size`, `$screen-md`. |
| Web Actions, Nanoflow Commons | Import `custom-variables` only; no Atlas names used. |
| Administration | No stylesheet. |

The bridge sets the base names; Atlas derives the shades (`--brand-primary-50`, `--gray-50` …) from
them with `color-mix()`. The suite's `check-theme.mjs` repeats this search on every run and lists any
Atlas name an installed module reads whose Atlas default is a literal the bridge does not
override: that literal (Atlas blue, a pixel size) is what shows through.

## After an Atlas Core update or a new Marketplace module

1. `check-theme.mjs` (the suite's, through `scripts/suite.mjs`) `--checkout <app> --module <theme>`: reports switches Atlas added
   or stopped reading, and Atlas names the new module reads.
2. Add new switches as `true` (unless it is one of the three), and new names to the bridge.
3. `compile-theme.mjs` (the suite's, through `scripts/suite.mjs`) to prove it compiles before Josh runs the app.
4. Never edit `themesource/atlas_core` or `atlas_web_content`; they are read-only references.
