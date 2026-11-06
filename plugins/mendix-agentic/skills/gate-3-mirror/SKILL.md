---
name: gate-3-mirror
description: Gate 3 of the mendix-agentic workflow — after Josh approves the Gate 2 plan, build the change in the UI mirror (`mirror/`), not the app, and hand him running pages, before and after screenshots and what the mirror cannot show; then stop for approval. Also covers the design loop while he iterates. Skipped when the change has nothing to show. Use when Gate 2 has been approved for a change with a visible surface or behaviour to try, or when Josh says "gate 3", "show me in the mirror", or "mock it up first".
---

# Gate 3 — build it in the mirror, then stop

The mirror is a React copy of the app generated from its model and compiled theme. A design round
trip there costs a page reload, not a model edit. It shows how a screen looks and what it is made
of; it never proves behaviour (Gate 6 does). The mirror's own rules are in `mirror/CLAUDE.md`;
read them before the first change in a session. The mirror is its own git repo: every git command there
asks Josh first, and the workspace's own backup doesn't cover it.

**Skip this gate** when the change has nothing to show (pure logic with no visible result, data
fixes, settings), or when the project leaves out the mirror step (`"mirror"` in `workflow.skip`).
Say so in one line and go to Gate 4.

## 1. Start current

First, the engine check (the mirror folder is the project's `workflow.mirror`, `mirror/` by default):

```
node "${CLAUDE_PLUGIN_ROOT}/mirror/engine.mjs" check --workspace "${CLAUDE_PROJECT_DIR}"
```

A `REFUSED:` means an engine file (one the suite installs and records) was changed in this project.
Stop and tell Josh which: the change goes to the suite, or into the project's own files (an
override, a proposed page, `DIVERGENCES.md`), before this gate runs. Never restore the suite's file
without his word; that would throw his project's change away. `not managed` (a mirror the suite has
not installed its engine in yet) is fine. `CANNOT RUN:` is a different problem, named on the line
(no mirror folder, an unreadable settings file, a damaged engine record): fix that or tell Josh;
it says nothing about an engine edit. `npm run sync` runs the same check inside the mirror.

In `mirror/`: `npm run sync`. If it reports OUT OF SYNC, `npm run generate` first. The mirror is
generated from the app, so it is stale after any model write; never build on a stale mirror.

**The reference pictures.** The mirror keeps one committed picture of every mirrored page in
`baselines/` (its own git), and every change is compared with them. Before anything is changed,
check the set is current: `npm run diff -- --reference`. Every page SAME (exit 0): go on. Every page it
compared SAME but some left out (exit 3, a `VERDICT-LEFT-OUT pages=N` line): go on, and carry the
LEFT OUT pages into the hand-off, because nothing compares them. Otherwise the set
is behind the app (a page added since it was shot, or an earlier change ported or styled and never
re-shot). If it stopped on "`<page>` has no reference" or "`<name>` is not a mirrored page", nothing
was compared. Work out the two lists by hand: the mirrored pages (`src/pages/registry.ts`) with no
folder in `baselines/`, and the folders in `baselines/` for pages no longer mirrored. Then run it
again naming only the pages in both (`npm run diff -- --reference <page>…`), so the rest are still
checked. Name as "moved before this change" the pages that DIFFER, the THEME CHANGED pages with
pixels moved (not the ones at 0), the mirrored pages with no reference, and the folders for pages
that are gone; then rewrite the set. A run that ends without its `VERDICT` line for any other
reason (a shot failed, a manifest can't be read) is not "behind": name the error and carry on
without the comparison, as below. If `baselines/` is missing or empty, skip the check and start the
set. Either way: `npm run diff -- --update-reference` (the whole set; it shoots each page twice; a
folder for a page that is gone stays, so delete it), then ask Josh to commit `baselines/` as its own
mirror commit, so this change is compared against the app as it is now. **A page that can't be shot
cleanly is left out, not the set**: a page with an unresolved marker (a role the app doesn't have,
a data source it can't fill), a page error, an off-host fetch, a missing asset, or two shots that
don't match gets no picture (an old one is deleted), and is listed with why in
`baselines/left-out.json`; the rest are written, all with one theme. The run ends `VERDICT
written=N left-out=N` and exits 1 when it left any out. Name each left-out page and why in the
hand-off: those pages are not compared with anything for this change, and `--reference` reports
them as LEFT OUT (exit 3; the check reads that as PENDING, never PASS). A failure that isn't one page's own
(the theme didn't compile or settle, a version or build mismatch, or a page that twice never got ready
or couldn't be held for the capture on a busy machine: the run retries it once) still writes nothing: name it and
carry on without the comparison. Don't change the project's sample data or pages just to get a
picture.

## 2. Before

`npm run shot -- <pages> --role <Role> --baseline`, once per role the plan says the change
affects (or `--all` for every width and role). These are the "before" pictures.

## 3. Build in the mirror only

Under the turn cap the plan names (loops are allowed here, never over model writes):

- **Page structure:** `npm run materialize -- <Page> --why "<ticket>"`, then edit
  `src/pages/<Page>.tsx` with library components only. A new page goes in `src/pages/proposed/`.
- **Behaviour:** an override in `src/flows/overrides/`, registered in its `LIST`. A generated flow
  is never edited by hand. The override is a specification: Gate 4 rebuilds it in the model by hand.
- **Data the page needs to show:** `fixtures/data/sample.json`, with real entity and attribute
  names.
- **Entities the model does not have yet:** `fixtures/domain/proposed-<ticket>.json`.
- **Styling:** the theme module's SCSS in the checkout. That file is in the app itself and
  uncommitted; name it in the handoff.

Nothing is written to the Mendix model at this gate.

## 4. Checks until green

**The quick check, after every change to the mirror** (outside the design loop below):
`npm run check -- <pages>`, naming the pages the change can move (`npm run blast -- <scss file>`
says which for a style edit). It runs the types, the stylesheet pipeline, the generated flows, the
quick tests (the suite's and the project's, from `test/suite/sizes.json` and `test/sizes.json`)
and the named pages against their reference pictures. It must end PASS or PENDING; a PENDING line
says what is outstanding and what clears it, and each one must be one this change expects. FAIL:
fix it before going on. A test that found nothing to check in this app is NOT RUN, never a pass.
`npm run lint` and `npm run shot -- <pages>` with no page error and no unresolved marker on a page
that has sample data complete the loop's exit.

Then, once, when the mirror has a reference set: `npm run diff -- --reference`, every page against
its reference picture. The pages the change was meant to move are expected to differ; **a page that
differs which the change was not meant to touch is a regression**: fix it, or name it to Josh as
one. When the change edited the theme's SCSS, the pages show THEME CHANGED with a pixel count; read
it the same way (`VERDICT-THEME moved=N` counts them), and compare the moved pages with what
`npm run blast -- <scss file>` names. Read `VERDICT-LEFT-OUT pages=N` too: the LEFT OUT pages were not
compared, so a change that touches one of them has no reference check there, and Josh looks at those
pages himself. `--reached-by` (only the pages an SCSS file reaches) is for the
styling fast lane, where nothing but SCSS changed.

## 5. Hand Josh

- the running app: the dev server URL for each page and role;
- the before and after screenshots (paths);
- the reference comparison: which pages moved (the `out/shots/<page>/reference/` images), split into
  the ones the change meant to move and any it did not, and the LEFT OUT pages (not compared, with why,
  from `baselines/left-out.json`) for Josh to look at himself;
- **when the project's `screenDemo.target` is `mirror`** and a user sees the change: a captioned demo
  video per role of the plan's **Demo** path, recorded in the mirror with `mendix-agentic:screen-demo`
  once the design loop has settled (never inside it), with its NOT SHOWN line;
- what changed, in one plain paragraph;
- **what the mirror cannot show** for this change: server-side rules, security and entity access,
  real data, scheduled or asynchronous work, Java and JavaScript actions, anything shown as a
  marker. One line each that bears on this change, so he is not approving a picture that hides
  the part that matters.

Then stop until he approves. If he rejects it, iterate here, not in the model. Update the plan's
**Status**.

## The design loop

While Josh is iterating on a design: `npm run dev` once, edit, give him the URL. No screenshots,
no checks and no subagents inside the loop; steps 2–4 run once the idea is settled. Say so when a
request is not an iteration (a whole-page rebuild is not a minutes-long change).

## After approval

**First, start the background check:** `npm run gate` in the mirror, in the background (the shell
tool's background mode; never wait for it). It runs the quick check plus lint, reconcile, the
background tests and the full reference sweep while the build goes on, and writes its result to
`out/verify/gate.json`. Gate 6 reads it (`node scripts/verify.mjs --status gate`). Start it once
per approval; a mirror change after that makes its result STALE, and Gate 6 runs it again.

Gate 4 takes it into the model: a page edit with `npm run port` (dry run first, see
`mirror/docs/port-procedure.md`), then `ped_check_errors` on that page, because the port is a
script and the error-check gate does not see its write. A behaviour override is rebuilt by hand
through the normal authoring path. At Gate 6, each changed screen in the running app is compared
with the screenshot approved here.

Once Josh has approved, bring the reference set up to date: `npm run diff -- --update-reference`
(the whole set; never a few pages; pages it leaves out are named in the hand-off), then ask him to commit `baselines/` in the same mirror commit as
the change that moved it. When the change edited the app (a port, an SCSS file), do it after his
next save and app run, so the pictures are of what the app now is. If the session ends before then,
the next Gate 3's *The reference pictures* check finds the set behind and rewrites it.

## The styling fast lane

**Off when `mirror.stylingFastLane` is `false`** in the project's settings (the app's checkout is never
written from the mirror): every styling change then goes through Gate 1 like any other change.

**Entry:** the change touches only the theme's SCSS. **Tripwire:** the moment it needs a page, a
widget, a caption or any model document, it goes back to Gate 1. The lane drops Gate 1's stop and
Gates 2 to 5 (the model half of the review included); Gate 6's evidence in the running app still
applies. In the mirror:

1. Before the edit (and after *The reference pictures* check under "1. Start current" above),
   `npm run blast -- "<selector>"` for the rule you will change, and report the screens it reaches.
2. After it, `npm run blast -- <scss file>` (the change against git HEAD): the screens it actually
   reaches. Then `npm run css:verify` (CHANGED is expected until the next app run) and the theme
   checks (`studio-pro-authoring/scripts/compile-theme.mjs`, then `check-theme.mjs`).
3. `npm run diff -- --reference --reached-by <scss file>`, and read `VERDICT-THEME moved=N`: how many
   of the reached screens moved, against their reference pictures. Read `VERDICT-LEFT-OUT pages=N` too:
   a reached screen the set leaves out was not compared, so it goes into step 4's look by name.
4. **One human look:** Josh, at the dev server, starting with the screens that moved (the
   `out/shots/<page>/reference/` images). **A screen that moved which this lane's step 1 `blast`
   never named stops the lane**: report it, and the change goes back to Gate 1. With no reference
   set (*The reference pictures* check could not start one), say so and Josh looks at the screens
   this lane's step 2 named.
5. Name the edited SCSS files, once.
6. After Josh's next save and app run, `npm run diff -- --update-reference`, and ask him to commit
   `baselines/` in the mirror.
