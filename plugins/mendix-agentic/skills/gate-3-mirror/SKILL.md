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

`npm run typecheck`, `npm run lint`, `npm run flows:check`, and `npm run shot -- <pages>` with no
page error and no unresolved marker on a page that has sample data. These are the loop's exit.

## 5. Hand Josh

- the running app: the dev server URL for each page and role;
- the before and after screenshots (paths);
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

Gate 4 takes it into the model: a page edit with `npm run port` (dry run first, see
`mirror/docs/port-procedure.md`), then `ped_check_errors` on that page, because the port is a
script and the error-check gate does not see its write. A behaviour override is rebuilt by hand
through the normal authoring path. At Gate 6, each changed screen in the running app is compared
with the screenshot approved here.

## The styling fast lane

**Off when `mirror.stylingFastLane` is `false`** in the project's settings (the app's checkout is never
written from the mirror): every styling change then goes through Gate 1 like any other change.

A change that touches only the theme's SCSS skips the gates. Before the edit,
`npm run blast -- "<selector>"` in the mirror and report the screens it reaches; after it,
`npm run blast -- <scss file>`, `npm run css:verify` and the theme checks
(`studio-pro-authoring/scripts/compile-theme.mjs`, then `check-theme.mjs`). No screenshot
comparison. The moment it needs a page, widget, caption or model document, it goes back to Gate 1.
