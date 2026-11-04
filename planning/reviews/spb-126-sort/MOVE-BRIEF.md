# Brief: bring one project's proof copy onto the suite's engine (project side only)

A proof copy of a project's workspace has just had the suite's mirror engine installed over its mirror
(`engine.mjs upgrade --take-suite all`). The engine files are now the suite's and are locked: their fingerprints are
in `<mirror>\.mendix-agentic\engine.json`, and `node C:\Users\Josh\code\JoshNorris-Titan\mendix-agentic\plugins\mendix-agentic\mirror\engine.mjs check --mirror <mirror>`
must stay `engine OK`. Which files are engine is `C:\Users\Josh\code\JoshNorris-Titan\mendix-agentic\plugins\mendix-agentic\mirror\machinery.json`
(engine = `machinery` globs minus `content` globs, and only files the suite's template ships; anything else is the
project's). The suite's template is `...\plugins\mendix-agentic\mirror\template`; its `CLAUDE.md` and file headers say
where a project's own things go (`src/layouts/app/`, `src/components/app/` with `APP_WIDGETS`, `src/components/app/specs.ts`
with `APP_SPECS`, `src/flows/overrides/`, `src/pages/proposed/`, `fixtures/data/*.proposed.json`, `DIVERGENCES.md`) and
which settings the workspace's `.claude\mendix-project.json` → `mirror` block takes (see `template\src\config.ts`).

Your job: make the copy's own (non-engine) files work with the new engine, so that in the copy's mirror
`npx tsc --noEmit`, `npx eslint --config eslint.config.js .`, `npx vitest run` and `npm run flows:check` give the same
result as before the upgrade or better. Compare against the untouched copy of the same mirror named in your prompt
(the "before" copy), and run the same four there first, so you know what already failed.

Rules
- Write only inside your proof workspace (named in your prompt). Never write in the real project folders, in the
  suite's repository, or in any other proof workspace. No git commits or pushes anywhere. No npm install unless
  `package.json` gained a dependency `node_modules` lacks (then `npm install` in the copy's mirror only).
- Never edit an engine file in the copy. When the engine is what's wrong (a bug, a missing hook, a declaration a
  project needs, an 11.12 difference), stop on that item and report it exactly: file, what, why, and the error it
  causes. Work around nothing by editing engine files.
- Generated content (`src/flows/generated/`, fixtures from pulls) may be regenerated with the mirror's own commands
  (`npm run flows:generate`, `npm run seed:all -- --check`), never by hand. Don't run commands that need Studio Pro.
- Keep the project's behaviour: move a project's own layout, snippet, widget, spec, role or rule into the project's
  places; update the project's own tests and pages to the engine's names (for example the engine's
  `mendix-internal/*` aliases instead of a release's hashed chunk names). Don't delete a test to make it pass; if a
  test checks something the engine now deliberately does differently (the sort changed it for every project), update
  the expectation and list it.
- Do not launch subagents.

Report (final reply)
1. Before vs after for each of the four checks (counts, and the failures left on each side by name).
2. The moves you made, grouped (layouts, widgets, specs, settings, tests, pages, regenerated content), one line each,
   written so the same moves can be repeated on the real mirror later.
3. Engine problems found (file, what, why, the error), most important first.
4. Anything you could not finish, and why.
