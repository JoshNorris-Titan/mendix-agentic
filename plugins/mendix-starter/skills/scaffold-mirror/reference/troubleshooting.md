# What each generate step reads, and when one fails

`npm run generate` (in `<ws>\mirror\`) runs 13 steps as separate processes (the first, "widgets", regenerates the
composite widget definitions from the checkout's widget packages) and prints the last
lines of any that failed. Results below are from the POC on Studio Pro 11.15.0 (2026-10-22).

| Step | Reads | Writes | Needs |
|---|---|---|---|
| pages | `<app>\mprcontents` (disk, last save) | `fixtures\model\*.json` (pages of `mirror.modules`, default: every non-Marketplace module; excluded pages left out; vanished ones removed) | nothing running |
| layouts | `<app>\mprcontents` | `fixtures\layouts\*.json` | nothing running |
| domain | the connection (`list_modules`, `ped_read_document`), read-only, after proving the app by its module set | `fixtures\domain\*.json`, `index.ts` | Studio Pro open on `mcpPort` |
| roles | project security on disk | `fixtures\data\roles.ts` | |
| enums | `<app>\mprcontents` | `fixtures\data\enumerations.json` | |
| gates | `<app>\deployment\web` (last app run) | `fixtures\data\gates.json` | a build |
| images | `<app>\deployment\web\img` | `fixtures\data\images.json` | a build |
| navigation | `<app>\deployment\web` | `fixtures\data\navigation.json` | a build |
| source | file times, the checkout's HEAD (`git rev-parse`, read-only) | `fixtures\SOURCE.md` | |
| seed | `fixtures\model`, the layout table | `src\pages\registry.ts`, `pages.ts` | |
| flows | `<app>\deployment\model\model.mdp` (last app run) | `src\flows\generated\**` | a build |
| css | `<app>\deployment\sass`, the install's Sass | nothing (compares with Studio Pro's `theme-cache\web\theme.compiled.css`) | a build |

## Common failures

- **domain: "does not serve <checkout>"**: Studio Pro on that port has another app open, or a
  module was just added and not yet visible. Open this app; rerun.
- **domain: connection refused**: Studio Pro is closed. `npm run generate -- --offline`, then rerun
  with it open before Gate 3.
- **gates / images / navigation / flows: missing `deployment\…`**: the app was never built, or was
  built with *Deploy for Eclipse* (which deletes `deployment\web\pages`). Run the app: the suite's `studio-pro-authoring/scripts/app-run.mjs --restart`.
- **css: CHANGED**: an SCSS file was edited since Studio Pro's last compile. Expected while
  styling; clears after the next app run.
- **shot / dev server: "MENDIX VERSION MISMATCH"**: the project file's `studioProVersion`, the
  install under `C:\Program Files\Mendix\`, and the last build disagree. Point them at one version
  (`mirror.mendixInstall` in the project file for a non-default install path).
- **A page throws "… is not reproduced"**: the model uses a widget setting Titan Time never had.
  Read the compiled page (`deployment\web\pages\<Page>.js`) for the classes it produces, add it to
  the component (and to `translator\patch\stale.ts` if it adds a class), mark it "starter" with
  the date, and check with `npm run stale` and `npm test`.
- **unmodelled: `not in this app's build: …`**: the page uses a pluggable widget that this app's
  build does not contain; a fresh app run after adding the widget to a page brings it in.
- **oracle: differs in key order only**: the Studio Pro version orders keys differently.
  `npm run oracle -- --all --write-order` merges the new order; rerun the oracle.
