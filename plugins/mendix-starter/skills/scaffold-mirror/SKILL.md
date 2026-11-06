---
name: scaffold-mirror
description: Give a new Mendix app its UI mirror on day one, step 7 of new-mendix-project — creates <workspace>\mirror\ from the suite's mirror as its own repo (gitignored by the workspace) with a private GitHub remote, installs it, generates it from the app's own model and compiled theme, adds the shipped components for the starter's four layouts, starts the dev server, and checks nothing needs adding to the workspace's instructions (Gate 3 and the styling fast lane are in the suite's gate-3-mirror skill). Use when new-mendix-project reaches the mirror step, when Josh says "set up the mirror", "scaffold-mirror", or when an app's mirror has to be rebuilt from scratch.
---

# Set up the UI mirror

> **Paths.** `${CLAUDE_PLUGIN_ROOT}` below is the **mendix-starter** plugin's folder (`plugins/mendix-starter` in the mendix-agentic repository, or `<cache>/<marketplace>/mendix-starter/<version>` when installed from Claude Code's plugin cache; the folder that holds this skill's `skills/` folder), even when this file is read as plain text rather than loaded as a skill. The suite's tools are run through the starter's `scripts/suite.mjs`, which is only there: never look for it in the mendix-agentic plugin.

The mirror is a React copy of the app where a change is built and shown to Josh (Gate 3) before
it is built in the model. It is generated from **this app's** model and compiled theme; only the
generic machinery (the engine) comes from the mendix-agentic suite's `mirror/template` (extracted from
Titan Time), and stays the suite's: it is recorded in the mirror's `.mendix-agentic/engine.json`,
upgraded with the suite (`upgrade-suite`), and `npm run sync` refuses when an engine file was edited
here. Which files are engine is the suite's `mirror/machinery.json`. Titan Time's pages, sample
data, behaviour overrides and divergence list are not part of it.

| Reference | Read it for |
|---|---|
| `reference/manual-text.md` | where the mirror's workspace rules live now (the suite), and what is still undecided |
| `reference/layouts.md` | the layout components (step 6): templates, registration, the menu |
| `reference/troubleshooting.md` | what each generate step reads, and what to do when one fails |
| the suite's `mirror/template/EXTRACTION.md` | what came from Titan Time, what was proven on 11.15, what is left |

`<plugin>` is this plugin's folder; `<ws>` the workspace root; `<app>` the checkout;
`<app-kebab>` the app name in lower-case kebab form (`Ameristar Orion X` → `ameristar-orion-x`).

## Before starting

- Ask nothing. Starting this skill approves `git init` and the first commit in `<ws>\mirror\`,
  and creating the private remote `JoshNorris-Titan/<app-kebab>-mirror` and pushing to it, unless
  the kickoff said `no mirror git` or `no remote` (`new-mendix-project/defaults.md`). Every later
  git command in the mirror asks, as its manual says.
- Steps 1–3 need no build (a background helper may run them early). Steps 4–8 need the app built
  since Sitting A9 (the four layouts): run it with
  `node "${CLAUDE_PLUGIN_ROOT}/scripts/suite.mjs" skills/studio-pro-authoring/scripts/app-run.mjs --restart`. Josh never runs it.
- Studio Pro is open on this app (step 4 reads the domain models over the connection, read only).

## Steps

1. **Check and copy** (copies files only; no git, no npm):
   ```
   node "${CLAUDE_PLUGIN_ROOT}/skills/scaffold-mirror/scripts/create-mirror.mjs" --workspace <ws>
   ```
   Every line must be PASSED. It checks the project file, Node, the Mendix install for
   `studioProVersion`, that the app has been built, and that the workspace ignores `/mirror/`,
   then copies the suite's mirror and records its engine files as the suite's. The project file
   is read through the suite's settings reader: an unset `checkout` is `main`, and any field set
   to a value of the wrong kind fails the check (fix the field; `add-layouts.mjs` does the same).
   If the kickoff said `no remote` or `no mirror git`, add `--no-remote`: it writes
   `"mirror": { "remote": false }` into `.claude/mendix-project.json`, so the mirror's engine and
   every later session know the mirror never gets a remote and is never pushed.
   Before the first build, add `--before-build` (the "app built" line is then NOT RUN); run
   `--check-only` again before step 4.
2. **Repo**: in `<ws>\mirror\`, `git init -b main`. The first commit comes after step 8.
3. **Install**, in `<ws>\mirror\`: `npm ci`, then `npx playwright install chromium` (once per
   machine; it is what `shot` drives). The browsers live in one machine-wide folder
   (`%LOCALAPPDATA%\ms-playwright`, unless `PLAYWRIGHT_BROWSERS_PATH` moves it), and the install
   clears out builds no registered Playwright install still claims. A project whose install
   isn't registered there loses its browser (seen 2026-10-28: `chromium-1248` went). If another
   project's browser tests then can't find their browser, run `npx playwright install` in it.
4. **Generate**: `npm run generate`. All 12 steps must say PASSED (`-- --offline` skips the
   domain pull when Studio Pro is closed; then rerun with it open before going on).
5. **Seed**: `npm run seed:all` lists the layouts with no component and the pages that do not
   seed cleanly. Then `npm run seed:ds`: every list fed by a flow the mirror cannot generate gets
   an empty-list binding in `fixtures/data/sample.json`, so it shows its written empty state
   instead of an `unresolved` marker (seen on Ameristar Orion X: `Core.DS_Account_Rows`). A page
   that still does not seed cleanly is noted in `DIVERGENCES.md` only if Gate 3 will need it.
6. **Layouts**: the starter's four layout components ship as templates. Check the compiled
   layouts against them, copy and register:
   ```
   node "${CLAUDE_PLUGIN_ROOT}/skills/scaffold-mirror/scripts/add-layouts.mjs" --workspace <ws>
   ```
   Every line must be PASSED. A FAILED layout line means the layout in the model differs from
   `scaffold-theme/reference/layouts-and-pages.md`: park it as a Sitting B6 row (the same
   difference `read-unit.mjs` reports). Then transcribe the menu into `src/layouts/navigation.ts`
   (`reference/layouts.md`), and `npm run seed:all` again: no layout without a component.
7. **Prove it**: `npm test`, `npm run typecheck`, `npm run lint`, `npm run oracle -- --all`, and
   `npm run sync`. If the oracle differs **only** in key order (its message says "key order"),
   run `npm run oracle -- --all --write-order`, then the oracle again.
8. **Look at it**: `npm run shot -- Core.Entry --role <a role>` and read the PNG. Start the dev
   server in the background (`npm run dev`); the entry page's URL goes in the report. Then
   `git add -A`, the first commit, and (unless `no remote`)
   `gh repo create JoshNorris-Titan/<app-kebab>-mirror --private --source . --remote origin --push`.
   If the repo already exists, add it as `origin` and push; if `gh` is not signed in, park the
   remote as a Sitting B6 row and go on.
9. **Workspace rules**: nothing to add. Gate 3 and the styling fast lane are in the suite's
   `mendix-agentic:gate-3-mirror` skill (this skill's `reference/manual-text.md` says so); this
   skill does not edit the root `CLAUDE.md`.

## What is Josh's

- Nothing during setup. Later: saying yes to each commit and push in the mirror.
- Being the acceptance test at Gate 3: the mirror shows; Josh decides.

## Rules this step sets

- The mirror is evidence about how a screen looks and what it is made of, never about behaviour.
- Nothing in the mirror writes to the model, except `npm run port -- <Page> --apply` at Gate 4 with
  Josh's approval (`<ws>\mirror\docs\port-procedure.md`; the write step is unverified on 11.15).
- Loops with a turn cap are allowed in the mirror only, never over model writes.
- After a Studio Pro upgrade: change `studioProVersion`, `npm install mendix@<version> --save-dev`,
  then step 7 (the goldens and the oracle are the upgrade check).

## Checks

Report each as **passed / failed / parked / not run**, with the command and its last lines:

1. **Copy**: `create-mirror.mjs` printed `7 passed, 0 failed` (or `6 passed, 0 failed, 1 not run`
   with `--before-build`, then `--check-only` shows "app built" PASSED before step 4). With
   `--no-remote`, one more PASSED line, `record no remote`, and
   `node "${CLAUDE_PLUGIN_ROOT}/scripts/suite.mjs" lib/settings.mjs --workspace <ws> mirror.remote`
   prints `false`.
2. **Install**: `npm ci` exited 0.
3. **Generate**: `generate: 12 passed, 0 failed, 0 not run`.
4. **Layouts**: `add-layouts.mjs` printed `0 failed`, and `npm run seed:all` names no layout
   without a component.
5. **Sample bindings**: `npm run seed:ds -- --check` exits 0.
6. **Goldens**: `npm test` reports every test passed (580 on 11.15.0).
7. **Types and lint**: `npm run typecheck` and `npm run lint` print no error.
8. **Oracle**: `npm run oracle -- --all` ends `N/N page(s) identical`.
9. **Freshness**: `npm run sync` prints `VERDICT IN SYNC` or `PENDING`; any `OUT OF SYNC` line is
   explained in the report (an Atlas design property on a Marketplace page is a known one).
10. **Theme**: `npm run css:verify` prints `PASS`.
11. **Renders**: `npm run shot` of `Core.Entry` wrote a PNG with no page error, showing the header,
    menu and skip link.
12. **Dev server**: the entry page's URL answers, and
    `/@fs/<app>/deployment/model/config.json` answers 403.
13. **Repo**: `<ws>\mirror\` is a git repo with one commit, `git -C <ws> status` does not list
    `mirror/`, and (unless `no remote`) `git -C <ws>\mirror status -sb` shows it tracking
    `origin/main`. With `no remote`: `git -C <ws>\mirror remote` prints nothing and
    `mirror.remote` is `false` (check 1).
