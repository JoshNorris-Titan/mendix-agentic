# Titan Time: the moves that put its mirror on the suite's engine (proved on a copy, SPB-126)

Done on `C:\Users\Josh\Mendix\spb-126-proof\titan-time\ui` (2026-11-04, suite 1.9.0). Repeat on the real
`C:\Users\Josh\Mendix\Titan Time\ui` at its move (SPB-102), after `engine.mjs upgrade --take-suite all`
(every refused file is decided on `reviews/spb-126-sort.html`).

## Settings (`Titan Time\.claude\mendix-project.json` → `mirror`)
- `defaultRole: "Consultant"`, `modules: ["Main"]`, `extraPages`: Core.Login, Core.AdministratorDashboard,
  Core.Account_Overview, Core.EmailsSent_Overview, Core.Account_New, Core.Account_Edit (the six `seed-all.mjs` hard-coded).
- Delete `ui/mirror.config.json` (the engine reads the settings file). `verifyThrough` → `VERIFY_THROUGH = "M5"` in the project's own `scripts/verify.mjs`.

## Layouts (`src/layouts/app/`)
- Move `src/layouts/TitanTopBarLayout.tsx`, `SprintrFeedback.tsx` and `snippets.tsx` (renamed `TitanSnippets.tsx`) into `src/layouts/app/`; imports one level deeper; `TitanTopBarLayout` takes the engine's `ContentLayoutProps` from `../SimpleLayouts.tsx`.
- New `src/layouts/app/TitanLayouts.tsx`: `TitanPopupLayout`, `TitanBlankLayout`, `MxModelReflectionPopupLayout`, `DocumentGenerationDefaultLayout` and their constants (from the old `SimpleLayouts.tsx`), on the engine's `MainPlaceholder` / `ScrollPopup`.
- `src/layouts/app/index.ts` re-exports all of them (pages keep importing from `src/layouts/index.ts`).
- `src/layouts/app/layouts.ts` → `APP_LAYOUTS`: Titan_TopBar_Layout (`menu: true`, snippets `Titan_Theme.Snip_MyProfile`, `Atlas_Core.FeedbackWidget`), Titan_TopBar_Blank (snippet `Atlas_Core.FeedbackWidget`), Titan_Blank, Titan_Popup and MxModelReflection.PopupLayout (`popup: true`), DocumentGeneration_Default.

## Lists and test groups
- `src/pages/app-lists.ts`: `SEEDED_PAGES` = Main.Assignment_NewEdit, Main.Project_Overview, Main.ProjectManagerDashboard, Main.ConsultantDashboard; `HAND_BUILT_PAGES` = Main.Reports, Main.Customer_NewEdit, Main.Assignment_NewEdit (old reasons kept); `CORPUS_EXCLUDED` = the 4 roundtrip before-values (`phase5/tip-before.json`, `phase5/wf-before.json`, `phase6-details/pb-before.json`, `wave3-pm/fix-nl-singular-before.json`).
- `test/app-projects.ts` → `APP_TEST_PROJECTS`: `browser` (every `*.browser.test.*` but the serial one, `maxWorkers: 3`, `groupOrder: 1`) and `browser-serial` (`test/S1/hot-swap.browser.test.ts`, `groupOrder: 2`), from the old `vitest.config.ts`. `package.json` `test:check` also runs `test/flows/`.

## Data
- `fixtures/data/enumerations.proposed-st17.json` and `-hr-tables.json` merged into `fixtures/data/enumerations.proposed.json` (st17 first, hr-tables winning), then deleted; `scripts/st17-contract.mjs` and `hr-tables-contract.mjs` write that file.
- `fixtures/data/sample.json` → `pages["Core.Login"] = { "defaultRole": "Anonymous" }`: the engine now gives a layout's page widgets the page's ids, so the sign-in button's Anonymous gate applies. Its baseline `baselines/Core.Login/Core.Login@1280@Consultant.png` renamed `…@Anonymous.png` (byte-identical) with `manifest.json` `png` and `role` updated.
- Regenerated: `fixtures/domain/index.ts` (`npm run pull -- domain-index`, offline), `fixtures/data/roles.ts` (generate's roles step), `test/S8/seeded/*.raw.json` (`S8_WRITE_SEEDED=1`), `src/flows/generated/` (`npm run flows:generate`: flows:check SAME, 251 files).

## Tests changed to the engine's names or behaviour
- Hashed client chunk names → `mendix-internal/system-texts`, `localization`, `attribute-ids`, `sorting` in `test/S3/env.tsx`, `test/S3/page/page.tsx`, `test/S4/client-env.ts`, `test/S8/listview.test.tsx`, `test/S8/oracle.tsx`.
- Menu `allowedRoles` optional in `test/S3/layout-widgets` and `test/S9/matrix`; snippet paths in `test/S4/layout-roles`, `scripts/flow-closure.mjs`, a `test/P3/documents` comment.
- Format strings `titan-mirror/…@1` → `mendix-mirror/…@1` in `test/P2/cli` and `test/S6/seeded/*.raw.json`.
- Expectations: `test/S0/config-and-verify` (settings file, `proveApp`, "does not serve"); `test/P2/run` (module-set proof); `test/P2/request|run|warnings` (an identity port is a no-op; W2 needs `allowNormalize`); `test/P2/mxunit` (`.mpr` index); `test/P3/documents` (147 snippets, 34 layouts: excluded documents left out); `test/S3/layout-widgets` (snippet grid inside `SnippetScope`); `test/S5/shot-daemon` (fingerprint names the settings file); `test/S7/stale` (`form-horizontal|form-vertical`); `test/S5/matrix`, `test/S9/pilots.ts` (roles in the model's order); `test/S6/roundtrip` (a snippet call seeds to `<SnippetCall>`); `test/S7/added-keys` (checks only witnesses whose page is in this app's fixtures); `test/S5/app.browser`, `test/P1/interactive.browser`, `test/S7/stale-banner.browser` (open the folded control bar with `sessionStorage mirror:chrome-open`).
- The tab icon now comes from the app's build (`deployment/web/img`); `public/app-icons/titan-icon*` are unused.

## Left for Titan Time's own tickets
- `test/P1` "before" proofs TT-742, TT-814, TT-815, TT-817 assert the older model; the regenerated flows come from the build where those tickets landed.
- `test/P3/widgets` ProgressBar goldens (4): the checkout's build has no ProgressBar; before the upgrade the whole file failed to load.
