# The starter's house style

For a project marked `conventions: "starter"` in `.claude/mendix-project.json`: an app the
`mendix-starter` plugin made, or one that adopted its conventions. Session start says when it applies.
A project that isn't marked follows its own instruction files instead, and this chapter doesn't bind it.
The project's own rules still win where they differ (core.md, "Which rules win"); a project's file
names its exceptions, such as a folder it doesn't have or an accepted security exception.

Until suite 1.7.0 this text was copied into each new app's `CLAUDE.md`, in the sections
`model`, `theme` and the unit-test lines of `gates`.

## Model

- Modules: Main (the business), Core (platform), the theme module. Marketplace modules are never
  edited; a needed change goes in the patch register.
- Folders are `<n>. <Name>` with Flows / Pages / Popups. Main: 100–400 one per role, 500–800 one
  per business object. Core: 900 Administrator, 901 Account, 903 Password, 905 Navigation, 993
  Change Log, 994 Migrations, 995 Unit Tests, 996 Test Utilities, 997 Scheduled Events, 998
  Configuration. Numbers are recorded in `docs/model-structure.md`. Every create sends its
  folderPath; no empty folders, no placeholder documents.
- Naming and placement: the suite's `rules/naming.json` (`naming.rules: "starter"`). The Code Reviewer
  checks them all; nothing refuses a name at write time.
- No attribute defaults, entity validation rules (except a business key's unique and required),
  event handlers or calculated attributes. Data changes go through ACT_ flows.
- Each list screen has an `<Object>Selection` holder and each dashboard a `<Role>Helper`; tables page
  through a DS_ flow.
- Every tunable value is a CONST_ in Core 998. Secrets ship blank and are set in the Portal.
- Explanations live in each element's Documentation. Stored entities state their expected size;
  past ~10k rows they get indexes on what they are filtered and sorted by.
- A business key only on entities whose rows leave the app.
- Pages use their own module's data, except Core's account and configuration entities.
- Unit tests live in Core 995 (`UT_<FlowName>_<Behaviour>`, no blind tests) and may call Main's
  flows; otherwise Core never depends on Main.

## Security

- Production level, strict mode on (checked, never set), demo users and guest access off, MxAdmin
  renamed, passwords length 15 with no character-mix rules.
- One module role per user role; Administrator has no Main role.
- Every access rule: row constraint, no create or delete, `defaultMemberAccessRights` "None" sent
  explicitly, attribute-level rights; status attributes and the change log read-only. Add rules
  with their own add, then read them back (`security.md`).
- Flows called from a page have their roles; sub-flows have none.
- Accounts: Core.Account (email is the identifier) with profile data on Core.AccountProfile; data
  links to Core.Account; password handling only in Core 903.
- `docs/security.md` lists the roles and every accepted exception.

## Runtime patterns (Core)

- Every constant and scheduled event has a row in `docs/environment-register.md`, added in the
  same change. `CONST_IsTestEnv` defaults to False.
- Data migrations run themselves at start-up (`SUB_Migrate_<Thing>_IfNeeded`, guarded by
  `Core.SUB_Migration_HasRun`, marker written last, Critical on failure, the app still boots).
  Large backfills are queued in batches. Destructive ones say `DESTRUCTIVE:` in Documentation and
  have a row in `docs/migrations.md`.
- Scheduled events and queued batches point at a `_Guarded` wrapper that logs Critical. Claude
  creates scheduled events with `jobs.mjs event-new` (`scripts.md`, *Scheduled events*), disabled.
- Every status change goes through one `SUB_<Entity>_SetStatus` and writes `Core.ChangeLog`.
- Custom error handler on every external or Java call; never Continue. Log nodes come from
  `docs/log-nodes.md`; Critical only when a person must act.
- Marketplace module code is changed only through `docs/marketplace-patches.md`.
- Test data for people comes from Core 996 seed scenarios; unit tests never use them.

## Screens and styling

- Styling lives in the theme module (`themesource/<theme>/web/`) and reaches widgets as its
  `app-` classes. Design properties stay `{}`, Style stays empty. Never an Atlas class, layout,
  page template or building block.
- Every colour, space and font comes from a purpose token in `_tokens.scss`; literal values live
  only in `_palette.scss`. A token change is listed in the plan with the screens it reaches.
- Layout is flex or grid on containers (`app-row`, `app-stack`, `app-gap-*`, `app-grid`,
  `app-page`). Tables follow `grid-tables.md` (in standard Mendix mode, Data grid 2 and Mendix's stock widgets instead: `pages.md`, *Standard Mendix mode*).
- Every page uses a `<Theme>.Layout_*` layout, has a meaningful title, one H1, labelled inputs,
  validation on submit and a written empty state. The focus ring is never removed.
- Layouts, nanoflows and the theme module order are Josh's Studio Pro steps on 11.15 (from 11.17 Claude makes layouts, from
  11.18 nanoflows).
- After any SCSS change: `scripts/compile-theme.mjs`, then `scripts/check-theme.mjs` (both in this
  skill). After a Studio Pro, Atlas or Marketplace update, also `check-widget-dom.mjs <version>`
  (in the mendix-starter plugin's `scaffold-theme/scripts`; where the starter is turned off, tell
  Josh it is due).
- Theme decisions (dark mode, languages, formats, remapped Marketplace pages) are in `docs/theme.md`.
