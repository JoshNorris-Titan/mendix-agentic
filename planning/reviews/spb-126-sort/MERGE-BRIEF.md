# Brief: merge the approved sort into the suite's mirror engine (one area per agent)

Repo: `C:\Users\Josh\code\JoshNorris-Titan\mendix-agentic`. Engine template you edit:
`plugins\mendix-agentic\mirror\template` (below: "the template"). Its manifest: `plugins\mendix-agentic\mirror\machinery.json`.
Its maintainer notes: `template\EXTRACTION.md`.

The approved rows are in `planning\reviews\spb-126-sort\agent-rows.json` and `extra-rows.json`. Each row has `batch`
(A–E; extra rows are batch `N`, assigned to areas below by path), `project`, `file`, `call`, `what`, `reason`, `where`,
`merge`, `risk`. Josh approved every call as written. The projects' mirrors (read only, never write there):
- tt `C:\Users\Josh\Mendix\Titan Time\ui` (starting point commit b59a2b5), Studio Pro 11.12.2
- wq `C:\Users\Josh\Mendix\WebCoQuote\ui` (starting point a8db79c), Studio Pro 11.12.2 (its `mendix` typings say 11.12.0)
- am `C:\Users\Josh\Mendix\Ameristar Orion X\mirror` (starting point 103d796; uncommitted changes count), 11.15.0
- bf `C:\Users\Josh\code\JoshNorris-Titan\Brookfield\mirror`, Studio Pro 11.12.6, `mendix` typings 11.15.0

## What to do, for the rows of your area

- `call: "suite"`: bring the change into the template as `merge` describes, adapted to the template (keep every
  newer suite change in the same lines; never copy a project file over the template's).
- `call: "project"`: put nothing of the project's own into the template. If `where` names a hook, setting or slot the
  engine needs so the project can carry it, build that hook in the template (see the contract below).
- `call: "drop"`: nothing, unless `risk` says the suite's file breaks a project; then fix the suite's file (usually a
  version switch).

## Josh's four decisions (apply them throughout your area)

1. **The suite is neutral everywhere, comments included.** No Titan Time, WebCoQuote/Sales, Ameristar or Brookfield
   names (pages, modules, entities, roles, people, layouts, file names, ticket ids such as TT-, JJ4784-, ST-), in
   code, comments, test data or messages, in **every** file of your area, not only the rows. Write fresh, specific,
   neutral examples (`Shop.Order_Edit`, `Shop.OrderLine`, `Admin.Account`); give different things different names.
   Do not copy WebCoQuote's rewording (it used `MyFirstModule.Example` for everything). A note that says where a rule
   was measured keeps the version and drops the app: "measured on 11.12.0", "seen on 11.15.0".
2. **One engine for 11.12 and 11.15.** Where the two versions behave differently (client function names, MCP request
   shapes, key orders, layout classes, widget versions), keep both behaviours behind a version switch, never one
   replacing the other. Use the contract below. A change seen only on 11.12 goes in for 11.12; on 11.15 it applies
   only when the change is version-independent (pure logic), otherwise behind the switch with a `// measured on
   11.12.x only` note.
3. **WebCoQuote's new abilities come in now** (snippets, sliding side menus, the new standard parts, Atlas layouts,
   glyph icons, linked-item filters, planned roles and pick lists, the no-op port, and the rest in the rows).
4. **The switches projects need are built now** (contract below).

## The contract (already in the template; don't edit these files, ask for changes in your report)

- `src/config.ts` → `loadConfig()` now also gives `defaultRole: string | null`, `plannedRoles: string[]`,
  `corpusFolders: string[]` (absolute), `stylingFastLane: boolean` (default true), `remote: boolean` (default true),
  read from `.claude/mendix-project.json` → `mirror.{defaultRole, plannedRoles, corpusFolders, stylingFastLane, remote}`.
  `mendixVersion` was already there.
- `src/model/mendix-version.ts` → `versionAtLeast(version, min)`, `parseVersion`, and for browser code
  `MIRROR_SETTINGS` (`{ name, mendixVersion, defaultRole, plannedRoles }`), filled by vite's define
  `__MIRROR_SETTINGS__`. Node code uses `loadConfig().mendixVersion`.
- The default role: page → sample data's `defaultRole` → `MIRROR_SETTINGS.defaultRole` → the first role the model
  lists that is not Anonymous. No role name is written in the engine.
- An app's own widgets: `src/components/app/index.ts` exports `APP_WIDGETS` (widget type id → component) and
  `src/components/app/specs.ts` exports `APP_SPECS` (the translator's widget specs for them, the shape
  `translator/specs.ts` uses). Both are project content, shipped as empty starting files. Area B creates
  `index.ts` and wires `APP_WIDGETS` into the widget lookup; area E creates `specs.ts` and merges `APP_SPECS`.
- An app's own pop-up layout: an `APP_LAYOUTS` entry (in `src/layouts/app/`) may carry `popup: true`; area D adds the
  field, area E feeds it into the mirror-only size props.
- Planned data files: `fixtures/data/enumerations.proposed.json` and `fixtures/data/gates.proposed.json` are project
  content; area C ships them empty (`[]` / `{}` or whatever shape the loader expects) and makes a missing file fine.
- Tab title: `index.html` uses `%MIRROR_TITLE%`, which vite replaces with the app's name (the lead adds that plugin).
- `stylingFastLane` and `remote`: area A writes the template `CLAUDE.md` so those sections say what to do when the
  setting is false (fast lane off: every styling change goes through Gate 1; remote off: never add a remote or push).

## Areas (files you own; you may add new files in them)

- **A**: root files (`CLAUDE.md`, `index.html`, `eslint.config.js`, `tsconfig.json`, `vitest.config.ts`), `docs/`,
  `scripts/`, `fixtures/*.mjs`, `fixtures/data/*.mjs`, `theme/`, `src/context.ts`, `src/mcp.ts`, `src/main.tsx`,
  `test/`. Not `src/config.ts`, `vite.config.ts` (the lead's).
- **B**: `src/app/`, `src/components/` (with batch-N rows under those paths).
- **C**: `src/data/`, `src/expr/`, `src/model/` (not `mendix-version.ts`), and the two `fixtures/data/*.proposed.json`.
- **D**: `src/flows/`, `src/layouts/`, `src/pages/` (with batch-N rows under those paths).
- **E**: `translator/` (with `translator/glyphicons.ts`).

Never edit a file outside your area: two other agents are editing the template at the same time. If your merge needs
a change in another area's file, describe it exactly (file, what, why) in your report and the lead applies it.

## Rules

- Read only outside the template. No git commands that write (no commit, add, checkout, stash). No npm install.
  Do not launch subagents.
- Keep each file's header comment true: it says what the file does and where its rules were measured.
- Where a row's `risk` asks for a check you cannot make without an app (an 11.15 recheck, a golden), keep the change
  behind the version switch and list it in your report under "to prove".
- If a row turns out wrong once you are in the code, don't force it: leave it out and say why.

## Report (your final reply)

1. Files changed or added, one line each.
2. Rows applied, by project and file; rows left out and why.
3. Requests to the lead: changes to other areas' files, `config.ts`, `vite.config.ts`, `machinery.json` (new
   content paths, new engine files outside the listed globs), new settings.
4. To prove: what needs a run on an 11.12 or 11.15 app, and which tests will change.
5. Titan/WebCoQuote/Ameristar/Brookfield names left anywhere in your area, with the reason (should be none).
