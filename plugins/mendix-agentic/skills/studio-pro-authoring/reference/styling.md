# Styling

Read this when a change needs a new look: a layout class, a table template, a colour, spacing, a
state style. All styling lives in the project's own theme module and reaches widgets as CSS classes.
Read `pages.md` for how classes are put on widgets.

## Mechanics: read Studio Pro's `theming` skill for file access only

`read_file /skills/theming/SKILL.md` (11.15.0) explains the `/theme/...` file tree and how
`read_file`, `write_file` and `glob` work on it. Everything else in it assumes Atlas and is
replaced below. Do not use the `design-properties` or `glyph-icons` skills at all.

## Where Mendix's skills and the starter disagree

| Mendix's skills say | The starter does |
| --- | --- |
| Work in `/theme/web/custom-variables.scss` by overriding Atlas variables | Work in the project's theme module, `/theme/themesource/<theme_module>/web/`. `/theme/web/` only maps the few Atlas variable names that the client base and Marketplace widgets need onto the starter's tokens, and holds the Atlas exclusion switches. |
| Design properties first, then classes | Never design properties, Atlas classes, building blocks, templates or Atlas layouts. |
| Never put classes on widgets; change a global variable instead | The project's own classes on widgets are the method. Inline `style` is always `""`. |
| Check Atlas version, migrate to Atlas 4 CSS variables | Not relevant: tokens are the theme module's own CSS custom properties. |
| Ask before any theme write | Theme changes are listed in the approved plan; no second ask. |

Atlas Core stays installed (Mendix marks it required) but its optional parts are switched off and it
is never edited: `themesource/atlas_core` and `atlas_web_content` are read-only references.

## Where files may be written

`write_file` may write only inside the file domains listed in the `glob` tool description. On
11.15.0 those are `/theme` (both `/theme/web/` and `/theme/themesource/<module>/web/`),
`/themesource` (a second root onto the same module sources, paths relative to it), `/jsactions`,
plus read-only or reference domains: `/version-control`, `/edc-schemas`, `/app-logs`, `/skills`
and `/pagegen/...`. Each `glob` result carries `isReadOnly`; trust that flag over this list. Use
the `/theme/...` form so every path in a session looks the same.

- Read before writing (`read_file`). For an edit, pass `oldString` exactly as it is in the file,
  matching once, and `newString`. Omit `oldString` only when creating a new file.
- A brand-new theme module comes from `ped_create_module` (ask Josh first, as that tool says) and
  the `scaffold-theme` skill. On 11.15 a new module gets its `web/main.scss` and `settings.json`
  at once.
- The theme module must be last in `themeModuleOrder` (App Settings, Web UI part; see
  `app-settings.md`), so its rules win.

## The theme module's layout

```
/theme/themesource/<theme_module>/web/
  main.scss          imports the files below, nothing else
  _palette.scss      raw values (the only place a literal colour lives)
  _tokens.scss       purpose tokens as CSS custom properties on :root
  _atlas-bridge.scss the Atlas variable names Marketplace stylesheets read, set from tokens
  _base.scss         base element styles
  _layout.scss       flex and grid helpers: app-row, app-stack, app-gap-*, app-grid, app-page
  _controls.scss     form controls and buttons
  _states.scss       empty, error, loading and success states, focus ring, sort arrows
  _tables.scss       shared grid-table rules (grid-tables.md)
  _screens.scss      per-screen rules, kept small
```

`app-` stands for the project's own class prefix; the setup skill picks it. Every class the pages
use is defined here; a class that exists nowhere is a bug. The full token list and contrast table
are in the mendix-starter plugin's `scaffold-theme/reference/tokens.md` (for an app the starter made; another project names its own).

## Tokens

```scss
:root {
  --app-space-1: 4px;  --app-space-2: 8px;  --app-space-4: 16px;  --app-space-6: 24px;
  --app-text: #1f2328;  --app-text-muted: #59636e;  --app-surface: #ffffff;
  --app-border: #d1d9e0;  --app-brand: #0b5cad;  --app-error: #b42318;
  --app-focus: #0b5cad;  --app-focus-width: 3px;  --app-focus-offset: 2px;
  --app-radius: 6px;
}
```

- Rules use `var(--app-…)`, never a raw colour or pixel value outside `_palette.scss`.
- Text tokens meet 4.5:1 against their surface (3:1 for large text and UI boundaries); check when a
  token changes, since every use moves with it.
- The focus ring is a token and is never removed (`outline: none` only together with the ring).
- The Atlas names that `/theme/web/custom-variables.scss` still defines point at these tokens
  (for example the brand colour variable set to `var(--app-brand)`), so Marketplace widgets pick up
  the same palette.

## Putting a class on a widget

```json
{"moduleName":"Orders","pageName":"Order_Overview","patches":[
 {"op":"replace","path":"/widgets/0/widgets/1/appearance/class","value":"app-stack app-gap-4"}]}
```

- Read the widget first and keep its existing classes unless the plan removes them.
- State-driven looks use `dynamicClasses` with an expression on the holder or `$currentObject`,
  returning one of the module's classes or `''`.
- `designProperties` stays `{}` and `style` stays `""`, whatever an older page carried.

## Seeing the result

After any SCSS change, run `studio-pro-authoring/scripts/compile-theme.mjs` (compiles with Studio Pro's
own bundled Sass into a temp file, never the checkout) and then `check-theme.mjs`. Then run the
app (`mendix_app`) and look at the changed screens in the browser.
