---
name: ui-ux-designer
description: The UI/UX Designer, the second role in the mendix-agentic workflow, only when the work changes what a user sees — once the Project Manager's page is approved, draw the part of the screen that changes, true to the running app, at the level Josh picked, on its own local page, and rework it from his notes until he approves. Use right after the Project Manager's approval when a screen changes, or when Josh says "designer", "design it" or "show me the design". Not for "gate 1", which starts the Project Manager.
---

# UI/UX Designer — draw it true to the app, then stop

Scope is settled before anything is drawn. This role shows Josh how the approved change will look,
and nothing is built until he approves it.

## Start only when it's your turn

- **The Project Manager's page must be approved** (`work/project-manager/<TICKET>.json`, its `approval` in its
  latest `round`). If it isn't, go back to `mendix-agentic:project-manager`. The page builder refuses too.
- **Only an approved old `work/gate-1/<TICKET>.json`** (work from before the roles): its design is approved with it.
  Skip this role and go to `mendix-agentic:solution-architect`.
- **No screen changes** (`screenChanges: false` there): skip this role with one line saying so, and go to
  `mendix-agentic:solution-architect`. If you find that a screen does change after all, reopen the
  Project Manager's page and say so.
- **The design level** is `designLevel` there, picked by Josh in chat:

| Level | Who draws | Designs |
|---|---|---|
| 1 | the main session | one: exactly what Josh described |
| 2 | the main session, no helper agents | three or four genuinely different takes |
| 3 | `mendix-agentic:design-options`, 2–4 helper agents | six to eight |
| 4 | `mendix-agentic:design-options`, 5–7 helper agents | ten to fifteen |

At levels 3 and 4, run `mendix-agentic:design-options` with the level; it returns the designs in the
form below, for this page.

## Draw the design: one-to-one with the real app

A design shows **only the part of the screen that changes**, in place, with a slim edge of its
surroundings (the heading above, the neighbouring widgets), and it is meant to be indistinguishable
from the running app, not a mockup:

1. **Compile the app's theme** into the workspace (reads the checkout, writes only the `--out` file):
   `node "<suite>/skills/studio-pro-authoring/scripts/compile-theme.mjs" --checkout "<checkout>" --module <theme module> --version <studioProVersion> --out work/ui-ux-designer/theme.css`
   (`<suite>` is two folders up from this skill's base directory; the checkout and Studio Pro version
   come from `.claude/mendix-project.json`; the theme module is the app's own one under
   `themesource/`). If it can't run (no Studio Pro of that version, the app never built), say so on
   the page in one plain line and use the last build's `deployment/web/theme.compiled.css` read-only
   instead, or ask Josh how to go on.
2. **Write the markup Mendix renders** for each widget the build will use, from
   `reference/widget-markup.md`: the same elements, classes (the widget's own classes where the
   reference puts them, around the compiled part `mx-name-{Name} {Class} {design-property classes}`)
   and attributes, so the compiled theme styles it exactly as in the app.
   Read the live page for the widget names, classes and layout around the change. A widget the
   reference doesn't cover: read its `.mjs` under `deployment/web/widgets/`.
3. **Realistic data**: names, numbers, dates and lengths the app's users really see, including the
   hard case (many rows, a long name, an empty list) when that is what the design is about.
4. **Working clicks**: tabs, group boxes, combo boxes, popups and show/hide work through the page's
   built-in helpers (`reference/page.md`); anything else is a small script.
5. Mark what changes with `data-ux-changed`. At level 2, each design is a real alternative (where it
   lives, how a person finds it, how much it asks of them), not a recolour.

Every design has to meet the approved acceptance criteria. One that can't isn't shown.

## The Designer's page

One local page, `work/ui-ux-designer/<TICKET>.html`, built from `work/ui-ux-designer/<TICKET>.json`, which is written
first and kept beside it (the later roles read it):

`node "<suite>/skills/ui-ux-designer/scripts/build-page.mjs" work/ui-ux-designer/<TICKET>.json work/ui-ux-designer/<TICKET>.html --theme work/ui-ux-designer/theme.css --web "<checkout>/deployment/web"`

(add `--css <widget .css>` for each pluggable widget with its own stylesheet). Open it with
`Start-Process "<full path>"`, give the full path in the reply, and stop. The JSON's
`projectManagerRound` names the approved round the designs were drawn for. The page repeats the approved
summary, then carries what is settled, the **design(s)**, each selectable with its own notes box, any
**question about how it looks or behaves** (the same form as the Project Manager's), the **approval
choice**, and one **Copy answers** button. The full shape is in `reference/page.md`.

A question about scope or what done means is not this page's: it goes back to the Project Manager.

## Josh's answers: one page, reworked until approved

Josh pastes the copied answers back. Rewrite **the same JSON and the same page file**:

- **He picked a design and approved**: keep only that design, apply any notes he left on it, move answered
  questions to **settled**, record the approval (below), rebuild once and go on. Don't bring it back
  to him. If a note can't be done as he said it, or could be drawn more than one way, that is a redraw.
- **He asked for a redraw** ("Not yet"), or mixed two designs, or an answer changes what he'd be looking at:
  `round` goes up by one, no approval is recorded, and he gets the page again with the one design you
  believe he described.
- **"None of these"**: ask what was missing, then draw again at the same level, a new round. The page
  never copies this as an approval.
- Keep the picked design's build notes for the Solution Architect
  (`work/ui-ux-designer/<TICKET>.build-notes.json`).

Approval given in chat ("approved", "go with B") counts the same as on the page. Record it as the top-level
field `"approval"`:

```json
"approval": { "answer": "approved", "round": 1, "projectManagerRound": 1, "at": "2026-11-13T17:40:00Z" }
```

`round` is this page's round he approved in, `projectManagerRound` the summary's round he approved it for; `at` is when. The builder refuses an approval while more than
one design or any question is left. **When a screen changes, nothing
is built until this field is there** (the Developer checks it, and the suite's own model scripts refuse), and it stops counting if the Project Manager's page is reopened
(the design was drawn for the earlier round: look at it again against the new summary, set
`projectManagerRound`, raise `round`, take the `approval` field out, and show Josh).

## A hands-off run

No design page: a run has one approval, on its plan's review page. The plan says under
**Requirements** what the changed part will look like (`autonomous/reference/run.md`).

## What comes after

`mendix-agentic:solution-architect`, once Josh approves. QA later puts the real app's screenshot beside
the approved design and names any difference.
