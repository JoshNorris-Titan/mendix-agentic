---
name: scaffold-theme
description: Set up a new Mendix app's look the mendix-starter way, step 6 of new-mendix-project — the project's own theme module (two-tier design tokens, flex/grid utility classes, empty/loading/error states, WCAG 2.2 AA baseline), Atlas Core kept but its styling switched off and bridged to the tokens, the project's own layouts (built by Josh in Sitting A, checked by Claude), sign-in, entry and error pages, the language/format/navigation settings from the defaults table, and the widget-to-browser reference rechecked against the installed Mendix version. Use when new-mendix-project reaches the theme step, when Josh says "set up the theme", "scaffold-theme", or after an Atlas Core, Marketplace or Studio Pro upgrade to re-run its checks.
---

# Set up the theme and screens

> **Paths.** `${CLAUDE_PLUGIN_ROOT}` below is the **mendix-starter** plugin's folder (`plugins/mendix-starter` in the mendix-agentic repository, or `<cache>/<marketplace>/mendix-starter/<version>` when installed from Claude Code's plugin cache; the folder that holds this skill's `skills/` folder), even when this file is read as plain text rather than loaded as a skill. The suite's tools are run through the starter's `scripts/suite.mjs`, which is only there: never look for it in the mendix-agentic plugin.

Front page only; detail is in `reference/`. `<Theme>` is the theme module, `<theme>` its
lowercase folder, `app-` the class prefix, `<app>` the checkout folder, `<plugin>` this plugin.
Never edit `themesource/atlas_core` or `atlas_web_content`.

| Reference | Read it for |
|---|---|
| `reference/setup-choices.md` | the defaults this step reads and where each one is written |
| `reference/tokens.md` | the two token tiers, contrast, dark mode, utility classes |
| `reference/atlas.md` | why Atlas stays, the switches, the variable bridge, after an upgrade |
| `reference/layouts-and-pages.md` | the layout trees (Sitting A9), remapping, sign-in, entry and error pages |
| `reference/layout-specs/` | the same trees as data, for `read-unit.mjs --expect` |
| `reference/accessibility.md` | the WCAG 2.2 AA baseline and the state classes |
| `reference/widget-dom.md` | what each widget becomes in the browser (stamped 11.15.0) |
| authoring `reference/grid-tables.md` | tables (this skill only ships their shared CSS) |

## Before starting

- Ask nothing. Read the Theme rows of the resolved table at the top of `work/setup.md`
  (`new-mendix-project/defaults.md` plus the kickoff's overrides): brand `#0b5cad`, system font
  stack, no icon, light only, `en_US` with its own formats, Responsive profile only.
- `list_modules` matches `.claude/mendix-project.json`, and `<Theme>` exists (step 3 made it).
- App Settings: React client `useOptimizedClient` is `Yes` (`app-settings.md`).

## Files part (steps 1–5: the theme helper, no connection)

The helper writes the theme files on disk in the checkout: they are plain files, not model
documents. The main session may use `write_file` (`/theme/...` paths) instead; the authoring
skill's `styling.md` has the mechanics.

1. **Render** into `work/theme-staging/` (the workspace, never the checkout):
   ```
   node "${CLAUDE_PLUGIN_ROOT}/skills/scaffold-theme/scripts/render-theme.mjs" --checkout <app> --module-name <Theme>
     --prefix app --app-name "<App>" --lang en --version <Studio Pro version> --out work/theme-staging
   ```
   The staged `_palette.scss` already holds the default brand and font. Only a `brand` or `font`
   override changes it (`setup-choices.md`).
2. **Theme module**: every file under `themesource/<theme>/web/` plus
   `themesource/<theme>/settings.json` (replace the stub `main.scss` whole).
3. **Switch Atlas off and bridge it**: `theme/web/exclusion-variables.scss`,
   `custom-variables.scss` and `main.scss` from staging. Save each file's old content to
   `work/theme-staging/before/` first.
4. **Compile and check** (both read only):
   ```
   node "${CLAUDE_PLUGIN_ROOT}/scripts/suite.mjs" skills/studio-pro-authoring/scripts/compile-theme.mjs --checkout <app> --module <theme> --version <v>
   node "${CLAUDE_PLUGIN_ROOT}/scripts/suite.mjs" skills/studio-pro-authoring/scripts/check-theme.mjs   --checkout <app> --module <theme> --prefix app
   ```
   Fix any FAIL before going on; paste the contrast numbers it prints into `_tokens.scss`.
5. **Plain files and record**: `theme/web/login.html` and
   `themesource/<theme>/public/error_page/{404,403,offline}.html`; fill the staged
   `workspace/docs/theme.md` from the resolved table and write it to the workspace's
   `docs/theme.md`; run `check-widget-dom.mjs <v>` (Check 8).

## Model part (steps 6–9: the main session)

6. **Sitting A items** are Josh's (`new-mendix-project/reference/manual-steps.md`): A3 UI
   resources and module order, A7 `<Theme>.JS_FocusMain`, A8 `Core.NACT_FocusMain` (every Core
   role), A9 the four layouts. This skill hands nothing out and asks nothing; it checks:
   - A7: `/jsactions/<theme>/actions/JS_FocusMain.js` exists. Write the body
     (`templates/jsactions/JS_FocusMain.user-code.js`) between the user-code markers.
   - A8: `read-unit.mjs` on the nanoflow shows the call and every Core role.
   - A9, for each of `Layout_Main`, `Layout_Plain`, `Layout_Popup`, `Layout_ModalPopup`:
     ```
     node "${CLAUDE_PLUGIN_ROOT}/scripts/suite.mjs" skills/studio-pro-authoring/scripts/read-unit.mjs --layout <Theme>.<Layout>
       --expect "${CLAUDE_PLUGIN_ROOT}/skills/scaffold-theme/reference/layout-specs/<Layout>.json"
     ```
     The differences across all four go to Josh in one list.

   Anything missing is parked (manual-steps.md → Parking) with steps 7 and 8; step 9 still runs.
7. **Pages** (once A9 passes): `Core.Entry` and `Core.NotFound` on `<Theme>.Layout_Main`, every
   Core role allowed, in Core `905. Navigation/Pages` (`layouts-and-pages.md`). Read each page's
   folder back; a page at the module root is parked as a Sitting B6 move. Then move the writable
   modules' pages off Atlas layouts; Marketplace pages are Josh's (`layouts-and-pages.md`).
8. **Navigation**: the Responsive profile's home page `Core.Entry`, not-found page
   `Core.NotFound`, app icon not `Atlas_Core.Content.Mendix` (none by default). Only the
   Responsive profile exists.
9. **Settings**: languages and date/time formats as the table says (`setup-choices.md`). With
   the defaults this is a read-back, not a write.

## Rules this step sets for every later change

- Styling lives in the theme module and reaches widgets as its classes. `designProperties` stays
  `{}`, *Style* stays empty, no Atlas class, layout, template or building block.
- Every colour goes through a purpose token; literal values live only in `_palette.scss`.
- Layout is flex or grid on containers (`app-row`, `app-stack`, `app-gap-*`, …).
- Every page: meaningful title, one H1, labelled inputs, validation on submit, written empty
  state, the theme's focus ring untouched (`accessibility.md`).
- After a Studio Pro, Atlas Core or Marketplace update, re-run step 4 and Check 8.

## Checks

Report each as **passed / failed / parked / not run**, with the call and its output:

1. **Compile**: `compile-theme.mjs` prints `PASS compile`.
2. **Theme checks**: `check-theme.mjs` has no FAIL (switches, modern client, `theme/web` files,
   theme module files, editor excludes, no raw colours, contrast, Atlas names).
3. **Theme module order** (A3): `compile-theme.mjs` prints `PASS order` (read from the last
   build's `theme.compiled.css` source map). `UNKNOWN order` means no build yet: run the app once
   (`app-run.mjs`) and re-check. `WARN order` means A3 is not done: park it.
4. **Layouts** (A9): `read-unit.mjs --layout … --expect …` reports no difference for all four;
   `pg_read_page` on `Core.Entry` shows `"layout": "<Theme>.Layout_Main"` and `slot: "Main"`;
   `ped_check_errors` on it is clean.
5. **Navigation**: home page `Core.Entry`, not-found page `Core.NotFound` (read back); only the
   Responsive profile.
6. **No Atlas layouts left in writable modules**: every page read in the app's own modules has a
   `<Theme>.Layout_*` layout; Marketplace pages are remapped or listed in `docs/theme.md`.
7. **Plain files**: the starter's `login.html` and the three error pages are in place
   (`read_file`, or on disk).
8. **Widget reference**: `check-widget-dom.mjs` prints `PASS`, or the changed widgets were
   re-read and `widget-dom.md` updated.
9. **In the browser** (Claude): `node "${CLAUDE_PLUGIN_ROOT}/scripts/suite.mjs" skills/studio-pro-authoring/scripts/app-run.mjs
   --restart` prints the URL. The sign-in page shows the starter's form; sign in as the admin
   (the local password from the table, A10); the entry page and a made-up page URL (not found)
   render on the theme; Tab from the top reaches "Skip to main content" first and it moves focus
   to the page content; the focus ring shows on every control; nothing sits under the header.
   Josh is not asked to look.
