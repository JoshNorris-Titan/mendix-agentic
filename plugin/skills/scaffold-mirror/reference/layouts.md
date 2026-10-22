# Layout components (step 6)

The mirror has no layout interpreter. Each layout the app's pages use is one small React component
in `<ws>\mirror\src\layouts\app\`, plus one entry in `src\layouts\app\layouts.ts`. Until a layout
has both, its pages render inside an `unmodelled: Layout` marker: the content shows, the layout's
chrome does not.

## The four starter layouts ship as templates

`scaffold-mirror/layout-templates/` holds the components for `<Theme>.Layout_Main`,
`Layout_Plain`, `Layout_Popup` and `Layout_ModalPopup`, taken from Ameristar Orion X's working
mirror (11.15.0, 2026-10-22). They match the trees in `scaffold-theme/reference/layouts-and-pages.md`.

| Template | Component(s) | Tree |
|---|---|---|
| `AppMainLayout.tsx` | `AppMainLayout` | `cntShell` › `btnSkipToMain`, `cntHeader` (header) › `txtAppTitle`, `cntNav` (nav) › `navMenu`, `btnSignOut`; `cntMain` (main) › Main |
| `AppPlainLayout.tsx` | `AppPlainLayout` | `cntPlain` › `cntPlainMain` (main) › Main |
| `AppPopupLayouts.tsx` | `AppPopupLayout`, `AppModalPopupLayout` | a `PopupWindow` ("popup" / "modal") › `cntPopup` › Main |

`scripts/add-layouts.mjs --workspace <ws>` does the whole step:

1. finds the theme module (the one non-Atlas module with a compiled `Layout_Main`; `--theme`
   overrides);
2. checks each `<app>\deployment\web\layouts\<Theme>.<Layout>.js` for every widget's
   `mx-name-<name> <class>` string, in tree order, its render mode, and the `Main` placeholder.
   A difference is FAILED and nothing is written (`--check-only` stops here);
3. writes the three files with `__THEME__` and the app title (read from the compiled
   `txtAppTitle`, else the project name) filled in. An existing file is kept unless `--force`;
4. adds the exports to `index.ts` and the four entries to `APP_LAYOUTS` in `layouts.ts`;
5. says whether `RESPONSIVE_MENU` is still empty.

When a layout tree changes in `layouts-and-pages.md`, change the template and the `LAYOUTS` table
in `add-layouts.mjs` in the same change.

## The menu (by hand)

`src\layouts\navigation.ts` → `RESPONSIVE_MENU` is transcribed from the compiled `Layout_Main`
(`navMenu`'s `menu` items): each item's caption, its action and its `allowedRoles`. A page item
compiles to `openPage` with `"name": "Core/Entry.page.xml"`; a microflow item compiles to
`callMicroflow` with an `operationId` only, so take the flow's name from the Responsive profile's
menu read over the connection (authoring `navigation.md`; `fixtures\data\navigation.json` holds
only the home pages). Ameristar Orion X's menu, as an example:

```ts
export const RESPONSIVE_MENU: readonly MenuItem[] = [
  { caption: "Home", action: { model: { $Type: "Forms$FormAction", pageSettings: { page: "Core.Entry" } }, allowedRoles: ["Administrator", "RoleB", "RoleA"] } },
  { caption: "Administration", action: { model: { $Type: "Forms$FormAction", pageSettings: { page: "Core.Administrator_Dashboard" } }, allowedRoles: ["Administrator"] } },
  { caption: "Change password", action: { model: { $Type: "Forms$MicroflowAction", microflowSettings: { microflow: "Core.ACT_MyPassword_Open" } }, allowedRoles: ["Administrator", "RoleB", "RoleA"] } },
];
```

## Any other layout

A layout outside the four (an added profile, a Marketplace layout a page keeps) is written by
hand with the shells in `src\layouts\`:

| Shell | Use it for |
|---|---|
| `MxPage` (`classes`, `style`) | the page root of a content layout: the layout's Class, then the page's |
| `LayoutScope` (`layout`) | wraps everything the layout itself places, so widget ids are `l.<Layout>.<name>` |
| `MainPlaceholder` | the `Main` placeholder: puts the page's content back in the page's own scope |
| `Container` (`name`, `renderMode`, `class`) | the layout's containers (`Header`, `Nav`, `Main`, `Div`) |
| `ActionButton`, `Text` (`src\components\`) | buttons and texts the layout places |
| `MenuBar` (`menu`) | a menu, fed from `src\layouts\navigation.ts` |
| `PopupWindow` (`title`, `classes`, `location: "popup" \| "modal"`) | the frame of a popup or modal popup layout |

The starter templates are the worked examples. Copy class strings exactly, in their order, from
the compiled file; `npm run pull -- layouts --all` writes the model side to `fixtures\layouts\`.

## Check it

1. `add-layouts.mjs` prints `0 failed`.
2. `npm run seed:all`: no layout without a component.
3. `npm run typecheck`.
4. `npm run shot -- Core.Entry --role <Role>` and read the PNG: header, menu, skip link, main.
5. `npm run blast -- ".app-header"` lists the layout's pages (the reach check reads layouts too).
6. Open the entry page in the dev server and Tab once: the skip link is the first stop.
