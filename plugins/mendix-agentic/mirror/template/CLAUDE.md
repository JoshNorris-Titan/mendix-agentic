# UI mirror

A React copy of this workspace's Mendix app (`..\<checkout>`, named in
`..\.claude\mendix-project.json`). It renders the app's pages with the app's own compiled theme and
one React component per Studio Pro widget, and runs the app's microflows as generated TypeScript
against sample data. **The mirror step happens here**: a change is built in the mirror, Josh looks
at a running app, and only then is it built in the model (the build step).

**Steps, rules and version are the project's.** This file names the workflow's steps by what they
do (understand, plan, mirror, build, review, verify, summary; the suite's Gates 1 to 7). Call each by
this project's name for it: `workflow.steps` in `..\.claude\mendix-project.json`, which session
start prints as *This project's workflow* (with no line, the suite's gate numbers stand). The
workflow itself is the suite's core and gate skills; this project's own rules are the files
`workflow.rules` names (relative to the workspace, `CLAUDE.md` by default), and where they differ
from this file they win. What depends on Studio Pro follows `studioProVersion` in the same file.

## Trust boundary

The mirror is evidence about **how a screen looks and what it is made of**. It is never evidence
about behaviour: there is no Mendix runtime, no server, no entity access, no real data, no commit
events, no scheduled events, no email, nothing asynchronous, and no Java or JavaScript action.
Prove behaviour in the app (the verify step). When something cannot be shown here, it is a marker on the
page (`unmodelled: …` or `unresolved`), never a silent gap.

## Git

Its own repo, gitignored by the workspace, so the workspace backup does not cover it. Any git
command here asks Josh first (commit and push included), unless he has said otherwise for this
session or this mirror's folder is listed in `git.freeRepos` in `..\.claude\mendix-project.json`:
then a plain add, commit, push to its own remote or branch switch goes through without asking, as
the suite's git guard allows (anything else still asks). Setup made the first commit and, unless the kickoff said `no remote`, a private GitHub
remote (`<owner>/<app-kebab>-mirror`); nothing else in git is pre-approved. **Never
write to the Mendix model from here** except through `npm run port --apply` in the build step
(`docs/port-procedure.md`).

**When `mirror.remote` is `false`** in `..\.claude\mendix-project.json` (the kickoff's `no remote`),
this mirror stays on this machine: never add a remote, never push, never create a repository for
it, and don't offer to. Local commits still ask first.

## The engine is the suite's

The engine (`src/app`, `src/components`, `src/data`, `src/expr`, `src/model`, the runtime parts of
`src/flows`, `src/layouts` and `src/pages`, `translator/`, `theme/*.ts`, `scripts/`, the tests, the
config files and this file) is installed and upgraded by the mendix-agentic suite, which records
each file's fingerprint in `.mendix-agentic/engine.json`. **Don't edit those files here.**
`npm run sync` refuses while one is changed. A fix that every project needs goes to the suite; a
behaviour this app needs goes in its own files: an override in `src/flows/overrides/`, a proposed
page, the menu, the layouts in `src/layouts/app/`, sample data, `DIVERGENCES.md`. Notes about this
app's mirror go in `DIVERGENCES.md` or the workspace's own `CLAUDE.md`, not here. `package.json` is
this app's: an upgrade adds the suite's scripts and any dependency it lacks, and never changes a
version (the `mendix` package follows the app's Studio Pro version). The list of which files are
which is the suite's `mirror/machinery.json`.

## Start with `npm run sync`

Once per session. **IN SYNC**, **PENDING** (work in flight; it names what clears it) or **OUT OF
SYNC** (re-run `npm run generate`, with Studio Pro open; `-- --offline` skips the domain pull).
Two clocks: the **save** clock (the model on disk) drives the pages and fixtures; the **build**
clock (an app run) drives the generated flows, role gates, images, navigation, `stale` and
`css:verify`. Say which clock your evidence came from. What moves the save clock depends on
`studioProVersion`: on **11.12.6 and 11.15** every connection write saves itself (no Ctrl+S to ask
for); on **11.12.2**, any other version, or with no version set, treat a write as unsaved until
Josh's Ctrl+S, and don't count on it either way: the evidence is mixed (Titan Time's 11.12.2
writes waited for Ctrl+S, the WebCoQuote proof copy's reached disk without it; SPB-191 re-tests).
So there the save clock is his Ctrl+S. The build clock is an app run: Claude runs it with
`app-run.mjs` on 11.15 where the project allows (`allowRunApp`); on 11.12.x it is Josh's F5 (that
connection has no run handler); on any other version, or with no version set, it is Josh's F5
unless the connection offers `execute_handler` with `mendix_app` and the project allows it (then
`app-run.mjs`, as on 11.15).

## Commands

| Command | For |
|---|---|
| `npm run generate` | rebuild the mirror from the model and the last build (13 steps, passed/failed each; the first writes the composite widget definitions from the checkout's widget packages) |
| `npm run sync` | am I current? |
| `npm run dev` | the app at the address Vite prints, http://127.0.0.1:5173/ unless that port is taken or the project's rules name another (`npm run dev -- --port <port> --strictPort`; `screenDemo.mirrorPort` is the one recordings use) (`/<Module>/<Page>?role=<Role>`; `/?render=<Module.Page>` is the page alone) |
| `npm run shot -- <Module.Page>… [--role R] [--all] [--baseline]` | screenshots and computed styles into `out/shots/` |
| `npm run blast -- <scss file \| selector>` | which pages a style rule reaches (the styling fast lane's check) |
| `npm run diff -- --reference [--reached-by <scss file>]` | every page (or only those the SCSS change reaches) against its committed reference picture in `baselines/` |
| `npm run diff -- --update-reference` | re-shoot and rewrite the whole reference set (a page that can't be shot cleanly is left out and listed in `baselines/left-out.json`); commit `baselines/` with the change that moved it |
| `npm run diff -- <pages>` | the session's "after" against the `shot --baseline` "before" (pixels and computed styles by widget) |
| `npm run css:verify` | does the mirror's Sass compile reproduce Studio Pro's stylesheet byte for byte |
| `npm run materialize -- <Page> --why "<reason>"` | give a page a TSX file to edit (`dematerialize` takes it away after the port) |
| `npm run flows:check` | generated flows still match the last build |
| `npm run reconcile -- <Page>` / `npm run stale` | fixture vs TSX vs model; widget names and classes vs the build |
| `npm run oracle [-- --all]` | the disk reader still agrees with Studio Pro (`-- --write-order` after an upgrade) |
| `npm run port -- <Page>` | build step: dry run of porting a page edit into the model |
| `npm run port:report -- <Page>` | build step: the port report for that page's latest port run (how it ran, warnings, what can't be reverted exactly) |
| `npm run check -- <pages>` | the quick check, after every mirror change; must end PASS or PENDING |
| `npm run gate` | the background check, started when Josh approves the mirror; the verify step reads it (`node scripts/verify.mjs --status gate`) |
| `npm run nightly` | the long unattended check (a scheduled job when `mirror.nightly` is on) |
| `npm test`, `npm run typecheck`, `npm run lint` | every test, types, lint |

## The three sizes of check

`scripts/verify.mjs` runs them; each ends PASS, PENDING (work in flight, with what clears it) or
FAIL, and writes `out/verify/<check|gate|nightly>.json`. The tests each size runs come from two
lists: `test/suite/sizes.json` (the suite's own tests, under `test/suite/`, `test/S2/`,
`test/flows/`) and `test/sizes.json` (this app's tests; this app's file). Every test file under
`test/` must be on one of them, or the check fails naming it. The suite's tests pick what they check
from this app; one that finds nothing suitable is reported NOT RUN, never passed. A test about this
app's own screens goes in this app's folders and on `test/sizes.json`, never under `test/suite/`.

## The mirror step and the design loop

The mirror step (build it here, then hand Josh running pages, before/after screenshots and what the mirror
cannot show) and the design loop are in the plugin's `mendix-agentic:gate-3-mirror` skill. Use it.

## Styling fast lane

**Off when `mirror.stylingFastLane` is `false`** in `..\.claude\mendix-project.json` (this app's
checkout is never written from the mirror, its SCSS included). Then there is no lane: every styling
change goes through the understand step like any other change, and the steps below do not apply.

**Entry:** the change touches only the theme's SCSS (`..\<checkout>\themesource\<theme>\web\`,
`..\<checkout>\theme\web\`). **Tripwire:** the moment it needs a page, a widget, a caption or any
model document, it goes to the understand step. The steps are in the `mendix-agentic:gate-3-mirror` skill
(*The styling fast lane*); in short: `blast` before and after the edit, `css:verify` and the theme
checks, `npm run diff -- --reference --reached-by <scss file>`, one look from Josh starting with the
screens that moved (a moved screen `blast` never named stops the lane), and after his next app run
`npm run diff -- --update-reference` with `baselines/` committed.

## Reference pictures

`baselines/<Module.Page>/` holds one committed picture per mirrored page (width 1280, the page's
default role) and the stylesheet fingerprints it was shot with. It is this app's, never the
suite's: an upgrade never touches it. A change is compared with it in the mirror step; a page that moved
which the change was not meant to touch is a regression. Rewrite it only whole
(`--update-reference`), never page by page. A page that can't be shot cleanly (an unresolved
marker, a page error, two shots that differ) is left out of the set and listed with why in
`baselines/left-out.json`; it is not compared until it shoots cleanly and the set is re-shot.

## Building pages

- Build a page the way this project builds it in the model. In standard Mendix mode
  (`standardMendixMode: true`) that is Mendix's own widgets: layout grids, Data grid 2 for tables,
  the stock and Marketplace widgets (the suite's `studio-pro-authoring/reference/pages.md`,
  *Standard Mendix mode*). Otherwise, unless the project's rules say different: layout is flex or
  grid on containers with the theme's classes, no layout grid for arranging; tables are a header
  row plus a list view of rows sharing one grid class, no Data grid 2 (`grid-tables.md`).
- A layout a page uses must have a component in `src/layouts/app/` (see its header); until then the
  page renders inside an `unmodelled: Layout` marker.
- Never `npm run seed:all -- --force`: it overwrites hand edits.
- The mirror's divergences from the app (what it does differently, by ID) start empty in
  `DIVERGENCES.md`; add an entry when this app needs one.
