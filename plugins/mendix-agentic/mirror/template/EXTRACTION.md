# Extraction of the UI mirror from Titan Time

> **Maintainer history, not installed.** This records how the template was first extracted (2026-10-22). Since SPB-126 (2026-11-04) the template carries no project names; the app names below are history only and must not reappear in the template's files.

What this folder is: the generic machinery of Titan Time's UI mirror (`C:\Users\Josh\Mendix\Titan
Time\ui`, read-only source), made app-independent so `scaffold-mirror` can give every new app a
mirror on day one. Written 2026-10-22. This file is for whoever maintains the template; it is not
copied into an app's mirror as a manual (the app's mirror reads `CLAUDE.md`).

Everything about the app now comes from the workspace's `.claude/mendix-project.json` (name,
checkout, mpr, mcpPort, studioProVersion, optional `mirror.{modules, extraPages, mendixInstall}`),
read by `src/config.ts`. Titan Time's `mirror.config.json` is gone. The template is pinned to
Studio Pro **11.15.0** (`mendix` typings, the 11.15 key-order table, the 11.15 fixes below).

## Inventory of `Titan Time\ui` (top level)

G = generic machinery, T = Titan-specific, E = entangled (generic code with Titan content inside).

| Part | Kind | In the template | State |
|---|---|---|---|
| `.git/`, `node_modules/`, `.cache/`, `out/` | T / generated | no | never copied |
| `.gitattributes`, `.nvmrc` | G | yes | same as Titan |
| `.gitignore` | G | yes | rewritten (same entries, Titan's test folders dropped) |
| `CLAUDE.md` (Titan's mirror manual) | E | rewritten | a short generic manual: trust boundary, git, sync, commands, Gate 3, design loop, styling fast lane (the reach check only; since suite 1.12.0, SPB-104, also the reference-picture comparison) |
| `README.md` (58 KB manual) | E | no | its rules live in `CLAUDE.md` and in each source file's header |
| `DIVERGENCES.md` | T | empty | each app builds its own list |
| `baselines/` (reference screenshots) | T | no | the pixel diff was dropped (decision); since suite 1.12.0 (SPB-104) each app starts its own set at its first Gate 3 |
| `demo/` (motion demo) | T | no | |
| `public/` (Titan icons) | T | no | `index.html` says where an app's favicon goes |
| `docs/port-procedure.md` | E | adapted | starter gates (port = Gate 4), 11.15 notes; Titan examples removed |
| `docs/lane-b-flow-closure.md`, `docs/tickets/`, `docs/proposals/` | T | no | |
| `eslint.config.js`, `tsconfig.json` | G | yes | tsconfig includes `test/`, `fixtures/`, `vitest.config.ts` |
| `index.html` | E | adapted | Titan title and icons removed |
| `mirror.config.json` | T | no | replaced by `.claude/mendix-project.json` (`src/config.ts`) |
| `package.json` / `package-lock.json` | E | adapted / regenerated | `mendix` typings 11.15.0; `generate`, `pull`, `test` added; `patch`, `diff`, `verify`, the contract scripts and the tier test scripts dropped |
| `vite.config.ts` | E | adapted | 11.15 client chunks found by content; a stand-in for widgets the app's build lacks |
| `vitest.config.ts` | E | rewritten | one unit project: `test/golden` + `test/S2` |
| `fixtures/pull-model.mjs` | E | rewritten | reads the app's modules; proves the app by its module set; 11.15 domain shape; prunes vanished pages |
| `fixtures/data/extract-enumerations.mjs` | E | adapted | every enumeration of every module |
| `fixtures/data/*.json` (sample, gates, images, navigation, enumerations) | T content | placeholders | empty until `npm run generate`; `sample.json` stays app content |
| `fixtures/domain/`, `model/`, `layouts/`, `snippets/`, `expr/`, `roundtrip/`, `schema/`, `SOURCE.md` | T content | no | generated per app; `SOURCE.md` is now written by `generate`, not by hand |
| `scripts/` generic: blast, css-verify, flows, materialize, dematerialize, oracle, port, prune-ports, reconcile, roundtrip, seed, seed-all, seed-check, shot, stale, sync | G/E | yes | seed-all, oracle, materialize, dematerialize adapted |
| `scripts/generate.mjs` | new | yes | the 12-step day-one build |
| `scripts/diff.mjs` | G | no | pixel diff dropped |
| `scripts/verify.mjs` | E | no | Titan's three-path runner over its 90 test files |
| `scripts/patch.mjs` | E | no | needed Titan's Python ledger (`tools/page_edit_ledger.py`); the library stays (the port uses it) |
| `scripts/flow-closure.mjs`, `*-contract.mjs` | T | no | Titan measurements and ticket contracts |
| `src/app/` (chrome, shot, blast, routes, provenance, daemon) | G | yes | usage examples de-Titaned |
| `src/components/` (one component per widget, composites, Marketplace widgets) | G | yes | `values.ts` uses the chunk aliases |
| `src/config.ts` | E | rewritten | workspace project file; 11.15 build-version source |
| `src/context.ts` | E | adapted | roles from `fixtures/data/roles.ts` (generated) |
| `src/data/` (runtime, store, session, xpath, gates, images, navigation, signin) | G | yes | `accounts.ts`: any `System.User` specialization signs in; proposed Titan enumerations removed |
| `src/expr/` | G | yes | same |
| `src/flows/` codegen, read, runtime, registry | G | yes | same |
| `src/flows/generated/` | T content | regenerated | per app by `generate` |
| `src/flows/overrides/` (70 Titan behaviour overrides) | T | empty | each app writes its own at Gate 3 |
| `src/layouts/` shells (MxPage, ScrollContainer, Placeholder, PopupWindow, MenuBar, LayoutGrid, Atlas popup layouts) | G | yes | LayoutGrid: FixedWidth and row Start added (11.15) |
| `src/layouts/` Titan layouts (TitanTopBarLayout, SprintrFeedback, snippets) | T | no | each app writes its own in `src/layouts/app/` |
| `src/layouts/navigation.ts` (menu) | T content | empty | app content |
| `src/mcp.ts` | new | yes | one read-only-by-default connection client (Titan had three) |
| `src/model/` (disk reader: BSON, units, light pages) | G | yes | excluded documents left out; key-order table merged with 11.15 |
| `src/pages/` (51 Titan pages) | T | no | render, registry, materialized and proposed machinery kept, empty |
| `test/golden/`, `test/S2/` | G | yes | the widget goldens; 580/580 pass on 11.15 |
| `test/` other tiers (S0–S9, P0–P7) | T / E | no | built on Titan pages and fixtures |
| `theme/` (Sass pipeline, stylesheet graph, verify, Inter) | G | yes | same; Inter rewriting is a no-op for the starter theme |
| `translator/` (seed/emit, patch, port, specs) | G | yes | layout table reads the app's layouts; format ids `mendix-mirror/*` |

The previous agent's copy (221 files, stopped while rewriting `pull-model.mjs`) was checked file by
file against Titan Time: about 160 were unchanged copies, the rest deliberate edits listed above.
Most "differences" were line endings only (the template is LF). Nothing Titan-specific remained
in code; Titan names remain only in comments that say where a rule was first measured.

## What was proven on 11.15 (POC, read-only, 2026-10-22)

From a scratch copy in `%TEMP%\claude\mirror-try\` pointed at `Ameristar Orion X\main`, port 7790:

| Step | Result |
|---|---|
| `npm ci` / `npm install` | works (Node 22.22.3) |
| `npm run generate` | 12 of 12 steps PASSED (pages, layouts, domain over the connection, roles, enums, gates, images, navigation, source, seed, flows, css) |
| `npm run typecheck`, `npm run lint` | clean |
| `npm test` (widget goldens against the 11.15 install) | 580 of 580 passed |
| `npm run oracle -- --all` (disk reader vs `pg_read_page`) | 16/16 identical after merging 11.15's key order (`-- --write-order`) |
| `npm run roundtrip` | 16/16 pages round-trip byte for byte |
| `npm run css:verify` | PASS: the compile reproduces Studio Pro's stylesheet byte for byte |
| `npm run blast` | file mode, `--against` mode and selector mode all work; a brand-colour change reaches all 13 compiled pages |
| `npm run flows:generate` | runs; over all 34 POC flows, 15 emit and 19 are refused with a reason (JavaScript/Java actions, REST call, cast, show home page, two shapes of branching), none crash |
| `npm run stale` / `npm run sync` | run; the one remaining difference is an Atlas design property (see below) |
| `npm run shot` | Administration.Account_Overview (Data grid 2), Account_Edit (popup), FeedbackModule.ShareFeedback rendered with the compiled theme |
| `npm run dev` | serves the app; the checkout's `deployment/model/config.json` answers 403 |
| `npm run port -- <Page> --no-tsx` (dry run) | READY, all five pre-flight checks pass, nothing sent |

Fixed for 11.15 on the way (each marked "starter" in the code): the build's version source
(no `rollup.config.mjs` any more; read from the chunk names), the client's hashed chunks (found by
content), 11.15 leaving out an all-default `type` object on attributes (asked for explicitly),
pages that are excluded from the project (not compiled; now left out), fixed-width layout grids and
row alignment Start, the 11.15 key order, a JSON import the dev server's Node side refused, a
crash in `seed:all` on the `proposed/` folder, and a missing widget in the app's build no longer
failing the whole dev server. After Ameristar Orion X (2026-10-22): the XPath reader accepts
`ends-with()` (`src/data/xpath.ts`).

## What is not proven, or partial

- **The port's write step (`--apply`) has never run on 11.15.** The tool schema matches
  (`pg_patch_page` with moduleName, pageName, patches). It is a Node script; the suite's shell hooks
  recognise `--apply` (restore point, first-write checks, error gate; SPB-151, proven on 11.12.2).
- **Layouts.** No layout interpreter exists: each layout a page uses needs a component in
  `src/layouts/app/`. The starter's four layouts ship as templates
  (`scaffold-mirror/layout-templates/`, copied and registered by `scaffold-mirror/scripts/add-layouts.mjs`),
  taken from Ameristar Orion X's working mirror (11.15.0, 2026-10-22): `shot` of
  `Core.Account_Overview` renders the header, menu, skip link and main area. Any other layout
  (Atlas, Marketplace) still renders inside an `unmodelled: Layout` marker.
- **The navigation menu** is transcribed by hand into `src/layouts/navigation.ts`; generating it
  from the build is open work (a menu item that calls a microflow compiles to an `operationId`,
  so the build alone does not name the flow).
- **Lists fed by a flow the mirror cannot generate** show an `unresolved` marker until they have a
  binding. `npm run seed:ds` gives each one an empty-list binding (`microflows[<flow>] = []`), so
  the page shows its written empty state; real sample objects replace it at Gate 3.
- **Atlas design properties** of the CSS-variable kind (Atlas "Row gap") compile to a class
  (`container`) and a style the mirror does not reproduce; `stale` reports it on the POC's home
  page. Starter apps use no design properties, so this is left.
- **Widgets Titan Time never used** throw or show `unmodelled` (on the POC: old-style glyph icons,
  the static image viewer, `System.ScheduledEventInformation`). A new app will meet more; each is a
  small, verifiable addition against the compiled page.
- **Flows**: Java and JavaScript actions, REST calls, casts and some branch shapes are refused
  (the flow is reported, never half-generated).
- Not tried: `materialize` / `dematerialize`, `reconcile` on an edited page, the shot daemon, the
  in-app chrome by hand, proposed pages, sample data, sign-in through the mirror.

## Remaining work (estimate)

| Item | Estimate |
|---|---|
| `--apply` on 11.15 with Josh, on a throwaway page; decide how the port's write reaches the error-check gate | 0.5 day |
| Generate the navigation menu from the build instead of by hand | 0.5 day |
| First real Gate 3 on a starter app (sample data, an override, a proposed page) and fixing what it finds | 1–2 days |
