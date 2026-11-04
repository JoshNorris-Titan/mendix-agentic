# WebCoQuote: the moves that put its mirror on the suite's engine (proved on a copy, SPB-126)

Done on `C:\Users\Josh\Mendix\spb-126-proof\webcoquote\ui` (2026-11-04, suite 1.9.0). Repeat on the real
`C:\Users\Josh\Mendix\WebCoQuote\ui` at its move (SPB-102), after `engine.mjs upgrade --take-suite all`
(every refused file is decided on `reviews/spb-126-sort.html`). Nothing here goes into `Sales-main`.

## Settings (`WebCoQuote\.claude\mendix-project.json` → `mirror`)
- `modules: ["SalesQuotation"]`, `defaultRole: "SalesAssociate"`, `plannedRoles: ["Purchasing"]`,
  `corpusFolders: ["test/fixtures/model"]`, `stylingFastLane: false`, `remote: false`.
- `ui/mirror.config.json` stays as the app's own file only for `verifyThrough` (its `scripts/verify.mjs`,
  `configuredMilestone()`, default M5) and `instanceModules` (two project tests). `pageModule`,
  `layoutsWithMenu`, `layoutDocuments` are now `mirror.modules`, `ATLAS_LAYOUTS` and `APP_LAYOUTS`.

## Layouts (`src/layouts/app/`)
- Move `SalesLayouts.tsx`, `LanguageSelector.tsx`, `SprintrFeedback.tsx` there; `ContentLayoutProps` from `../SimpleLayouts.tsx`; `LanguageSelectorSnippet` and `FeedbackWidgetSnippet` drop their own `SnippetScope` (the engine's `LayoutSnippet` wraps each snippet).
- Merge the old `src/layouts/snippets.tsx` into `src/layouts/app/snippets.tsx` → `APP_SNIPPETS`: `Atlas_Core.FeedbackWidget`, `Atlas_Core.LanguageSelectorWidget`, `Atlas_Core.LanguageSelectorWidget_Dark`.
- `src/layouts/app/index.ts` exports the Dc/Webco layouts and constants, `SprintrFeedback`, `LanguageSelectorSnippet`, `SIMULATED_LANGUAGE`, `FeedbackWidgetSnippet`.
- `src/layouts/app/layouts.ts` → `APP_LAYOUTS`: `DataConnect_UI.DC_Default` (`menu: true`), `DataConnect_UI.DC_PopupLayout` (`title: true`, `popup: true`), `SalesQuotation.WebcoLogin`.

## Widgets and specs
- `src/components/marketplace/OutlookDropZone.tsx` → `src/components/app/`, in `APP_WIDGETS` under `hyperlocal.outlookdropzone.OutlookDropZone`; its spec → `src/components/app/specs.ts` → `APP_SPECS` (`...PLUGGABLE` + `editable` + the same `object` keys).

## Lists and test groups
- `src/pages/app-lists.ts`: stays empty (WebCoQuote's old lists were empty).
- `test/app-projects.ts` → `APP_TEST_PROJECTS`: `browser` (every `*.browser.test.*` but the serial list, 3 at a time, `groupOrder: 1`), `browser-serial` (`test/S1/hot-swap.browser.test.ts`, `groupOrder: 2`). `package.json` `test:check` also runs `test/flows/`.

## Data
- Regenerated: `fixtures/domain/index.ts` (`npm run pull -- domain-index`, offline), `fixtures/data/roles.ts` (generate's roles step: Administrator, SalesAssociate, Anonymous, Manager, Purchasing).
- The 4 raw sidecars in `out/seed/` labelled `webcoquote-mirror/raw-sidecar@1`: re-seed the three with fixtures (`npm run seed -- fixtures/model/<Page>.json`: BusinessPartner_NewEdit, QuoteAttachment_Header, QuotesDashboard); relabel `MyFirstModule.Home_Web.raw.json` to `mendix-mirror/raw-sidecar@1` (same format).
- Re-run `npm run seed:all -- --check` against the real checkout at the move (the proof checkout is older, so 40 fixtures read as stale there).

## Tests changed to the engine's names or behaviour
- Hashed chunk names → `mendix-internal/*` in `test/S3/env.tsx`, `test/S3/page/page.tsx`, `test/S4/client-env.ts`, `test/S8/oracle.tsx`; `test/S3/oracles/client-source.ts` keeps `mendix/BVREe3yJ` for `t` (no alias for it; declared in `test/S3/mendix-s3.d.ts`).
- `readCorpus(cfg.uiRoot, cfg.corpusFolders)` in `test/S6/helpers.ts`, `test/S5/pages.test.tsx`, `test/S7/lint.test.ts`.
- Expectations: `test/S3/marketplace` (`missingCheckoutWidgets`, Unmodelled stand-in); `test/S0/config-and-verify` (settings file, `proveApp`, "does not serve"); `test/S0/instance-and-write-guards` (the port client's app proof replaces the `--port`/`--instance` refusals); `test/P2/run` (no marker, module-set proof, app name `WebCoQuote`); `test/P2/cli` (`mendix-mirror/port-ledger@1`); `test/P3/documents` (34 layouts); `test/S5/shot-daemon` (fingerprint names the settings file); `test/S7/added-keys` (`/not re-provable/`).
- `src/instance-proof.ts` is now used only by its own S0 test; retire it when convenient.
