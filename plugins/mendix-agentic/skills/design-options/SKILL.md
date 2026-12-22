---
name: design-options
description: Design levels 3 and 4 of the UI/UX Designer in the mendix-agentic workflow — have helper agents (2–4 at level 3, 5–7 at level 4) each design a genuinely different take on the part of the screen that changes, several designs each (6–8 or 10–15 in all), drawn in the exact markup Mendix renders so the app's own compiled theme styles them, then put them on the Designer's page for Josh to pick from. Use when the Designer works at level 3 or 4, or when Josh says "/design-options", "show me some options for this", "design a few versions of the filter bar" (then ask which level, 3 or 4, with a recommendation).
---

# /design-options

Many real alternatives for one part of a screen, on the Designer's page. This is the helper-agent half
of the UI/UX Designer (`mendix-agentic:ui-ux-designer`): levels 1 and 2 are drawn by the main
session itself; levels 3 and 4 come here. Read-only against the app: nothing writes to the model,
the checkout or the theme.

| Level | Helper agents | Designs per agent | Designs in all |
|---|---|---|---|
| 3 | 2–4 (default 3) | 1–3 (default 2) | 6–8 |
| 4 | 5–7 (default 6) | 1–3 (default 2) | 10–15 |

**Scope.** The part of the screen that changes (a filter bar, a row's actions, an empty state, a
step in a form), never a whole app. If Josh names something bigger, say which part you will design
and ask once.

**First, the approval.** The designs go on the Designer's page, which can't be built until the Project Manager's page is
approved for this work: `node "${CLAUDE_PLUGIN_ROOT}/lib/role-records.mjs" <TICKET> --designer` must say `ok`. If it says the summary
isn't approved or has no record (a record from before 3.0.0 alone doesn't count here), start with `mendix-agentic:project-manager`
before launching any helper.

## 1. Gather the brief (read only)

- **The part and the problem**, in Josh's words: what it is, who uses it, what is wrong or missing
  today, what a good design must do. This is the approved summary and acceptance criteria.
- **What is already decided**: Josh's answers so far (both pages' settled lists), or the plan's
  requirements when this runs later.
- **How it looks today**: the live page (`pg_read_page`, narrow paths). Note what surrounds the part
  that changes; the designs show a slim edge of it.
- **The project facts**: run `node "${CLAUDE_PLUGIN_ROOT}/lib/settings.mjs" review` in the workspace and
  keep its output word for word. It says which screen rules the designs are held to: the starter's
  only for a project marked `conventions: "starter"`, otherwise the project's own rule files.
- **The compiled theme**: `work/ui-ux-designer/theme.css` from the Designer's first step (compile it there first if
  it is missing; `ui-ux-designer` says how).

## 2. Run the workflow

Run the plugin's saved workflow **`mendix-agentic:design-options`** (`/mendix-agentic:design-options`)
with these args (full shape: `reference/workflow-args.md`):

```json
{ "ticket": "TT-812", "element": "Orders list filter bar", "level": 3,
  "brief": "<the part, who uses it, what is wrong today, in plain words>",
  "mustDo": ["..."], "constraints": ["<what Josh has already settled>"],
  "readFirst": ["<the live page's read-out, saved as work/ui-ux-designer/<TICKET>.page.json>"],
  "projectFacts": "<what settings.mjs review printed>",
  "themeCss": "work/ui-ux-designer/theme.css",
  "markupGuide": "${CLAUDE_PLUGIN_ROOT}/skills/ui-ux-designer/reference/widget-markup.md" }
```

`agents` and `designsPerAgent` override the level's defaults inside its range (the workflow refuses a
combination outside it). Pass `directions` (one short string per agent) when Josh already named the
takes he wants. The run is in the background; wait for its result, do not poll. It returns the
designs (ids A, B, C… in agent order), one rules-and-markup check per agent, and any agent that
returned nothing.

If designs are missing, say which, and rerun those directions once: the same args with
`"rerun": true`, `directions` set to just the missing ones, the same `level` and `designsPerAgent`,
and `firstId` set to the first run's `agents` × `designsPerAgent` (the highest id index in hand + 1:
a dropped agent's letters stay unused, so 3 agents × 2 with the middle one dropped leaves A, B, E, F
and the rerun takes `firstId: 6`, giving G and H). A rerun may use one agent, and `firstId` plus its
designs may not pass the level's top count (8 at level 3, 15 at level 4); if it would, rerun with
`designsPerAgent: 1` or draw the missing ones yourself. If the rerun comes back empty too, carry on
with what came back and say so on the page.

## 3. Put them on the Designer's page

Workflow scripts cannot write files, so the main session does:

1. Read the checks. Fix a design whose markup Mendix would not render, or drop it and say so. Rule
   notes Josh should weigh go into that design's `watchOut`, in plain words.
2. Copy each design's `id`, `title`, `summary`, `markup`, `script`, `css`, `frame`, `good` and
   `watchOut` into the `designs` list of `work/ui-ux-designer/<TICKET>.json`; mark the one you recommend
   `"recommended": true`. Keep each design's `buildNotes` in `work/ui-ux-designer/<TICKET>.build-notes.json`
   for the Solution Architect.
3. Build and open the page exactly as `ui-ux-designer` says (`build-page.mjs`).

## 4. After Josh picks

Follow `ui-ux-designer`, *Josh's answers*: picked and approved means no new round; a redraw is one. Keep
only the picked design's build notes. When a plan already exists, record the pick in its
**Decision log** (Decision, Why in his words, Alternatives by letter with the page path,
Reversibility) and update Requirements where the pick adds anything.

## Checks (report each as passed / failed / not run)

1. The workflow returned the level's number of designs (name any dropped and what was done).
2. Every design kept has markup Mendix renders (the check, plus the builder's class note) and a
   `data-ux-changed` mark.
3. `build-page.mjs` printed `passed  page written` (quote the line).
4. Page opened with `Start-Process` (not run if the command failed; give the path anyway).
