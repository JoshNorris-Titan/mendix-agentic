# {{APP_NAME}}: theme and screens

Written by `scaffold-theme` on {{DATE}} (Studio Pro {{STUDIO_PRO_VERSION}}). Change a decision here
first, then the theme. Rules for using the theme are in the suite's house style (`studio-pro-authoring/reference/starter-house-style.md`, Screens and styling); this file is the
record of what was chosen and why.

## Choices made at setup

From the run's resolved defaults (`work/setup.md`; the table is `new-mendix-project/defaults.md`).
Nothing here was asked; an override in the kickoff line is marked as one.

| Choice | Value | Notes |
|---|---|---|
| Theme module | `{{THEME_MODULE}}` (folder `themesource/{{THEME_FOLDER}}`) | Last in Theme module order |
| Class and token prefix | `{{PREFIX}}-` | Classes `.{{PREFIX}}-*`, tokens `--{{PREFIX}}-*` |
| Brand colour | {{BRAND}} | Raw value in `_palette.scss` |
| Font | {{FONT}} | Default: the system stack (no download) |
| App icon | {{ICON}} | Default: none (the profile does not use Atlas's Mendix icon) |
| Dark mode | {{DARK_MODE}} | Default: light only, every colour through a purpose token |
| Default language | {{LANG_DEFAULT}} | Other languages: {{LANG_OTHERS}} |
| Date and time formats | {{DATE_FORMATS}} | Per language in App Settings > Languages |
| Number format | follows each language | Mendix sets it from the language |
| Navigation profiles | {{NAV_PROFILES}} | Default: Responsive only |
| Anonymous users | {{ANONYMOUS}} | Off: sign-in is `login.html`. On (token-link add-on): also the `SignIn` page |
| Sign-in email label | "User name" (the runtime's own label, kept) | The runtime relabels the field from `login_i18n.js`; the override is in `layouts-and-pages.md` → Sign-in |

## Dark mode decision

{{DARK_MODE_REASON}}

Light only means: no dark token set and no Atlas `_theme-dark` import, but no rule may use a raw
colour, so adding a dark set later is one `:root[data-theme="dark"]` block in `_tokens.scss` that
re-points tier 2.

## Atlas

Atlas Core is installed and its styling is switched off (`theme/web/exclusion-variables.scss`):
every optional switch true; `bootstrap`, `mxui` and `base` false. Atlas layouts, page templates,
building blocks and design properties are excluded from the editor (`themesource/{{THEME_FOLDER}}/settings.json`).
Atlas names Marketplace stylesheets read are set from the tokens (`_atlas-bridge.scss`,
`custom-variables.scss`).

## Layouts and screens

| Item | Status | Built by |
|---|---|---|
| `{{THEME_MODULE}}.Layout_Main` (Responsive) | {{S_LAYOUT_MAIN}} | Josh, Sitting A9; Claude checks the tree |
| `{{THEME_MODULE}}.Layout_Plain` (Responsive, no navigation) | {{S_LAYOUT_PLAIN}} | Josh, Sitting A9; Claude checks the tree |
| `{{THEME_MODULE}}.Layout_Popup` (Popup) | {{S_LAYOUT_POPUP}} | Josh, Sitting A9; Claude checks the tree |
| `{{THEME_MODULE}}.Layout_ModalPopup` (Modal popup) | {{S_LAYOUT_MODAL}} | Josh, Sitting A9; Claude checks the tree |
| Skip link (`JS_FocusMain` in the theme, `Core.NACT_FocusMain` in Core 905) | {{S_SKIP}} | Josh creates the documents (Sitting A7, A8); Claude writes the action body |
| `login.html` | {{S_LOGIN}} | Claude (`write_file`) or Josh |
| `Core.Entry` home page | {{S_ENTRY}} | Claude |
| `Core.NotFound` page | {{S_NOTFOUND}} | Claude |
| Static error pages (404, 403, offline) | {{S_ERRORPAGES}} | Claude (`write_file`) or Josh |
| Pages remapped off Atlas layouts | {{S_REMAP}} | Claude for writable modules, Josh for Marketplace modules |

## Marketplace pages still on Atlas layouts

Pages in Marketplace modules that were remapped by hand. A module update reverts them; redo after
each update and list them in the patch register.

| Page | Was | Now |
|---|---|---|
