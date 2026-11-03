# Layouts, sign-in, entry and error pages

Read this at setup (steps 5–8 of the skill) and whenever a layout changes. `<Theme>` is the theme
module's name, `<theme>` its lowercase folder, `app-` the prefix.

## What the connection can and cannot do (11.15.0)

| Item | Over the connection | Source |
|---|---|---|
| Create, read or change a layout | **No.** `Document type 'Pages$Layout' cannot be created`; reads answer `No API registered for unit type 'Pages$Layout'` | tested-limits, 2026-10-22 |
| Page's layout | A page read shows `"layout": "<Module>.<Layout>"` and `widgets: [{"$Type":"Pages$Content","slot":"Main",…}]`. Changing it with `pg_patch_page` (`replace` on `/layout`) is untested (unverified on 11.15) | POC read, 2026-10-22 |
| `/theme/web/login.html` | **Readable** with `read_file` (not listed by `glob`, which shows only `.scss`/`.json`). `write_file` untested (unverified on 11.15) | POC read, 2026-10-22 |
| `/theme/web/index.html` | Not present in a fresh app (`Not Found`); the runtime uses its built-in template. Creating it with `write_file` is untested (unverified on 11.15) | POC read |
| `/theme/themesource/<theme>/public/…` | **Readable** with `read_file` (e.g. Atlas Core's font licence), not listed by `glob`. `write_file` untested (unverified on 11.15) | POC read |
| `/jsactions/<module>/actions/<Name>.js` | In the writable domains list; the action document itself must exist first | glob tool description |
| Navigation home page and not-found page | Readable; writes untested (unverified on 11.15) | authoring `navigation.md` |

**When `write_file` refuses one of the plain files** (login, error pages, JS action body), write
it at the same path inside the checkout on disk: these are theme files, not model documents.
Note in the step's row of `work/setup.md` which file went that way. Never do this for anything
under `mprcontents/` or the `.mpr`.

## The skip link and the layouts: Sitting A7–A9

Josh builds these in Studio Pro as part of Sitting A (`new-mendix-project/reference/manual-steps.md`
copies the exact shapes from here). Nobody asks him to confirm: Claude checks each item from the
model files on disk and sends every difference in one list. Every widget gets the exact name
shown; classes are typed in *Appearance > Class*; *Style* stays empty; no design properties.

**A7. The skip-link action** (needed by Layout_Main)

Right-click `<Theme>` in the App Explorer > *Add other* > *JavaScript action*. Name
`JS_FocusMain`. No parameters; return type *Nothing*. Save.
*Claude checks*: `/jsactions/<theme>/actions/JS_FocusMain.js` exists, then writes the body
(`templates/jsactions/JS_FocusMain.user-code.js`) between `BEGIN USER CODE` and `END USER CODE`.

**A8. The nanoflow**

In **Core**, folder `905. Navigation`, *Add nanoflow*. Name `NACT_FocusMain`. One activity:
*Call JavaScript action* `<Theme>.JS_FocusMain`. Allowed roles: every `Core` role.
(Claude cannot create or read nanoflows over the connection. A nanoflow used from a layout
needs allowed roles, and Mendix only offers the nanoflow's own module's roles; the theme module
has none, so it lives in Core. The JavaScript action needs no roles and stays in the theme
module.)
*Claude checks*: the suite's `studio-pro-authoring/scripts/read-unit.mjs` on `Core.NACT_FocusMain` shows the
call to `<Theme>.JS_FocusMain` and every Core role allowed.

**A9. The four layouts.** The trees below are the spec; the same trees as data are in
`layout-specs/<Layout>.json`. *Claude checks* each one with:

```
node "${CLAUDE_PLUGIN_ROOT}/scripts/suite.mjs" skills/studio-pro-authoring/scripts/read-unit.mjs --layout <Theme>.<Layout>
  --expect "${CLAUDE_PLUGIN_ROOT}/skills/scaffold-theme/reference/layout-specs/<Layout>.json"
```

A change to a tree here is made in the matching `layout-specs` file in the same change, and in
the mirror's layout templates (`scaffold-mirror/layout-templates/`).

**1. `Layout_Main`** (every normal page)

Right-click `<Theme>` > *Add other* > *Layout*. Name `Layout_Main`, layout type *Responsive*,
start from a blank layout (not an Atlas one). Build:

```
cntShell        Container, render mode Div,     class app-shell
  btnSkipToMain   Action button, render as Link, caption "Skip to main content",
                  class app-skip-link, On click: Call a nanoflow Core.NACT_FocusMain
  cntHeader       Container, render mode Header, class app-header
    txtAppTitle     Text, caption = the app name, class app-app-title
    cntNav          Container, render mode Nav,  class app-nav
      navMenu         Menu bar, menu source: the Responsive profile's menu
    btnSignOut      Action button, caption "Sign out", On click: Sign out, class app-end
  cntMain         Container, render mode Main,   class app-main
    Main            Placeholder, named exactly "Main"
```

If the blank layout already has a placeholder, rename it `Main` and move it into `cntMain`.
`btnSkipToMain` must be the first widget, so it is the first thing Tab reaches.

**2. `Layout_Plain`** (in-app error pages, and the sign-in page if anonymous users are ever on)

Same dialog, type *Responsive*:

```
cntPlain        Container, render mode Div,  class app-plain
  cntPlainMain    Container, render mode Main
    Main            Placeholder "Main"
```

**3. `Layout_Popup`** (type *Popup*) and **4. `Layout_ModalPopup`** (type *Modal popup*):

```
cntPopup        Container, render mode Div, class app-popup
  Main            Placeholder "Main"
```

No buttons in any layout: save or cancel buttons placed in a layout break under strict mode.
Popup pages put their own buttons in a `cntPopupFooter` container with class
`app-popup-footer`. The popup's title comes from the page's *Title*.

**Then** (Claude): once `read-unit.mjs` reports no difference for all four, create the entry
page (below) on `Layout_Main` and read it back; its `layout` and `slot: "Main"` prove the layout
and placeholder names in the live model. Then `ped_check_errors` on it.

## Moving pages off Atlas layouts

Atlas Core's `Atlas_Default`, `Atlas_TopBar`, `PopupLayout` and the other Atlas layouts use the
placeholder name `Main`, the same as the starter's, so content maps one to one.

- **Find them:** in Studio Pro, Atlas_Core > Layouts > right-click each layout > *Find usages*
  (Josh). Over the connection, `pg_read_page` on each page of the writable modules shows its
  `layout`.
- **Writable modules (Claude):** read the page, record its layout, then
  `{"op":"replace","path":"/layout","value":"<Theme>.Layout_Main"}` (or `Layout_Popup`), read
  back, `ped_check_errors`. Untested on 11.15: try it on one page first; if refused, it becomes a
  Josh step.
- **Marketplace modules (Josh, Studio Pro):** open the page > *Properties* > *Layout* > pick the
  starter layout > accept the placeholder mapping (`Main` → `Main`). A module update reverts
  this: list every remapped page in `docs/theme.md` and the patch register, and redo after an
  update. Pages Josh decides to leave on Atlas layouts are listed there too, with the reason.
- The theme's `settings.json` hides Atlas layouts from the new-page dialog, so nothing new lands
  on them.

## Sign-in

- **No anonymous users (the default).** The runtime serves `login.html`. The starter's version
  (`templates/theme/web/login.html`) keeps every id the runtime's `login.js` needs (`loginForm`,
  `loginHeader`, `loginMessage`, `usernameLabel`, `usernameInput`, `passwordLabel`,
  `passwordInput`, `loginButton`), drops Atlas's split-screen markup and glyphicons, sets
  `lang`, `autocomplete="username"`/`"current-password"`, and replaces the eye icon with a real
  Show/Hide button (`aria-pressed`). Styled by `_screens.scss`. The runtime replaces the labels
  from `login_i18n.js` in the user's language.
- **The email field reads "User name".** The template labels it "Email", but the runtime's
  `login.js` overwrites `usernameLabel` and the input's placeholder with `i18nMap.username` from
  the generated `js/login_i18n.js`, which says "User name" (seen on Ameristar Orion X, 11.15.0).
  The starter keeps it (defaults.md) and notes it in `docs/theme.md`. To show "Email" instead,
  either change the login page's user-name text in Studio Pro's system texts (App > Language >
  System texts; the right entry is unverified on 11.15), which keeps it translatable, or add one
  line to `login.html` after the `login_i18n.js` script:
  `<script>window.i18nMap && (window.i18nMap.username = "Email");</script>` (one language only).
  Either way, check the label in the browser after the next app run.
- **Anonymous users on** (token-link add-on only): also a `Core.SignIn` page on `<Theme>.Layout_Plain`
  with Mendix's sign-in widgets (login ID, password, sign-in button, validation message), set as
  the profile's sign-in page. Josh builds it in Studio Pro; the add-on owns that step.
- Never Atlas's or the SSO module's login pages (Mendix SSO's are deprecated).

## Entry page (Claude, over the connection)

`Core.Entry` (folder `905. Navigation/Pages`) on `<Theme>.Layout_Main`, title "Home", allowed for
every `Core` role: a `cntPage`
container (class `app-page`) with an H1 text "Welcome to <App>" and one sentence. Set it as the
Responsive profile's home page (`navigation.md`). Role-based home pages later point at `NAV_`
flows; this page stays the fallback.

## Error pages

| Situation | Page | Who |
|---|---|---|
| Unknown page URL inside the app | `Core.NotFound` (`905. Navigation/Pages`) on `<Theme>.Layout_Main`, title "Page not found", H1, one sentence, a link button to the home page. Set as the profile's not-found page. | Claude |
| Path does not exist on the server | `public/error_page/404.html` | Claude (`write_file`) or on disk |
| Blocked by IP filter or client certificate | `public/error_page/403.html` | same |
| App stopped | `public/error_page/offline.html` (can take up to an hour to show on Mendix Cloud) | same |

The static pages live in the theme module at `/theme/themesource/<theme>/public/error_page/`
(Mendix's location for a theme module; `theme/web/error_page/` would override it). They may load
nothing outside `/error_page/`, so styles are inline and colours are literal copies of the token
values, named beside each one. When a token changes, update them too.

## Where the pages live, and their names

Pages and nanoflows allow only module roles of their own module, and the theme module has no
roles (`scaffold-security`), so every page and nanoflow the theme step needs lives in **Core**,
folder `905. Navigation`: `Core.Entry`, `Core.NotFound`, `Core.SignIn` (when anonymous users are
on) and `Core.NACT_FocusMain`, each allowed for every `Core` role (the anonymous role for
`SignIn`). The theme module keeps only styling, layouts and the `JS_FocusMain` action. On
Ameristar Orion X (11.15.0) the pages created over the connection landed at the module root and
Josh moved them (no move tool); whether a page create honours `folderPath` is unverified on 11.15.
Read each page's folder back, and park a misplaced page as a Sitting B6 move to
`905. Navigation/Pages`.

`Core.Entry`, `Core.NotFound` and `Core.SignIn` do not carry a page-kind suffix; they are listed,
module-qualified, as exemptions in the page-suffix rule (`rules/naming.json`). (First set this way
on Ameristar Orion X, 2026-10-22.)
