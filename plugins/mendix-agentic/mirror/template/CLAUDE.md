# UI mirror

A React copy of this workspace's Mendix app (`..\<checkout>`, named in
`..\.claude\mendix-project.json`). It renders the app's pages with the app's own compiled theme and
one React component per Studio Pro widget, and runs the app's microflows as generated TypeScript
against sample data. **Gate 3 happens here**: a change is built in the mirror, Josh looks at a
running app, and only then is it built in the model (Gate 4). The gates are in `..\CLAUDE.md`.

## Trust boundary

The mirror is evidence about **how a screen looks and what it is made of**. It is never evidence
about behaviour: there is no Mendix runtime, no server, no entity access, no real data, no commit
events, no scheduled events, no email, nothing asynchronous, and no Java or JavaScript action.
Prove behaviour in the app (Gate 6). When something cannot be shown here, it is a marker on the
page (`unmodelled: …` or `unresolved`), never a silent gap.

## Git

Its own repo, gitignored by the workspace, so the workspace backup does not cover it. Any git
command here asks Josh first (commit and push included), unless he has said otherwise for this
session. Setup made the first commit and, unless the kickoff said `no remote`, a private GitHub
remote (`<owner>/<app-kebab>-mirror`); nothing else in git is pre-approved. **Never
write to the Mendix model from here** except through `npm run port --apply` at Gate 4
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
Two clocks: the **save** clock (on 11.15 every write saves itself) drives the pages and fixtures;
the **build** clock (an app run; Claude runs it with `app-run.mjs`) drives the generated flows,
role gates, images, navigation, `stale` and `css:verify`. Say which clock your evidence came from.

## Commands

| Command | For |
|---|---|
| `npm run generate` | rebuild the mirror from the model and the last build (13 steps, passed/failed each; the first writes the composite widget definitions from the checkout's widget packages) |
| `npm run sync` | am I current? |
| `npm run dev` | the app at http://127.0.0.1:5173/ (`/<Module>/<Page>?role=<Role>`; `/?render=<Module.Page>` is the page alone) |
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
| `npm run port -- <Page>` | Gate 4: dry run of porting a page edit into the model |
| `npm run port:report -- <Page>` | Gate 4: the port report for that page's latest port run (how it ran, warnings, what can't be reverted exactly) |
| `npm run check -- <pages>` | the quick check, after every mirror change; must end PASS or PENDING |
| `npm run gate` | the background check, started when Josh approves the mirror; Gate 6 reads it (`node scripts/verify.mjs --status gate`) |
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

## Gate 3 and the design loop

Gate 3 (build it here, then hand Josh running pages, before/after screenshots and what the mirror
cannot show) and the design loop are in the plugin's `mendix-agentic:gate-3-mirror` skill. Use it.

## Styling fast lane

**Off when `mirror.stylingFastLane` is `false`** in `..\.claude\mendix-project.json` (this app's
checkout is never written from the mirror, its SCSS included). Then there is no lane: every styling
change goes through Gate 1 like any other change, and the steps below do not apply.

**Entry:** the change touches only the theme's SCSS (`..\<checkout>\themesource\<theme>\web\`,
`..\<checkout>\theme\web\`). **Tripwire:** the moment it needs a page, a widget, a caption or any
model document, it goes to Gate 1. The steps are in the `mendix-agentic:gate-3-mirror` skill
(*The styling fast lane*); in short: `blast` before and after the edit, `css:verify` and the theme
checks, `npm run diff -- --reference --reached-by <scss file>`, one look from Josh starting with the
screens that moved (a moved screen `blast` never named stops the lane), and after his next app run
`npm run diff -- --update-reference` with `baselines/` committed.

## Reference pictures

`baselines/<Module.Page>/` holds one committed picture per mirrored page (width 1280, the page's
default role) and the stylesheet fingerprints it was shot with. It is this app's, never the
suite's: an upgrade never touches it. A change is compared with it at Gate 3; a page that moved
which the change was not meant to touch is a regression. Rewrite it only whole
(`--update-reference`), never page by page. A page that can't be shot cleanly (an unresolved
marker, a page error, two shots that differ) is left out of the set and listed with why in
`baselines/left-out.json`; it is not compared until it shoots cleanly and the set is re-shot.

## Building pages

- Layout is flex or grid on containers with the theme's classes; no layout grid for arranging.
- Tables are a header row plus a list view of rows sharing one grid class; no Data grid 2.
- A layout a page uses must have a component in `src/layouts/app/` (see its header); until then the
  page renders inside an `unmodelled: Layout` marker.
- Never `npm run seed:all -- --force`: it overwrites hand edits.
- The mirror's divergences from the app (what it does differently, by ID) start empty in
  `DIVERGENCES.md`; add an entry when this app needs one.
