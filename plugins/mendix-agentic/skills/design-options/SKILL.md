---
name: design-options
description: During a mendix-agentic plan (Gate 2, or while a Gate 3 mirror screen is being discussed), have 3–5 agents each design a genuinely different take on one UI element, build one local comparison page with a working mockup of each and Good / Watch out / Size notes, open it for Josh, and record his pick in the plan's decision log. Use when Josh says "/design-options", "show me some options for this", "design a few versions of the filter bar", or a plan has a screen decision nobody can settle in words.
---

# /design-options

One UI element, several real alternatives, one page to choose from. Read-only against the app:
nothing here writes to the model or the theme. The pick becomes a plan decision; Gates 3 and 4
build it.

**Scope.** One element or one section of a screen (a filter bar, a row's actions, an empty state,
a step in a form), not a whole app. If Josh names something bigger, say which part you will design
and ask once.

## 1. Gather the brief (read only)

- **The element and the problem**, in Josh's words from the conversation: what it is, who uses
  it, what is wrong or missing today, what a good design must do.
- **What the plan already fixed**: requirements and decisions in `work/plans/<TICKET>.md` that the
  designs must not reopen.
- **How it looks today**: the live page (`pg_read_page`, narrow paths) and, if the workspace has a
  mirror, the mirror screen's file. Note the paths; the agents may read them.
- **The project facts**: run `node "${CLAUDE_PLUGIN_ROOT}/lib/settings.mjs" review` in the workspace and
  keep its output word for word. It says which screen rules the designs are checked against: the
  starter's only for a project marked `conventions: "starter"`, otherwise the project's own rule files.
- **The project's tokens**: `glob /theme/themesource/*/web/_tokens.scss`, then `read_file` it and
  keep only the `:root { … }` block. A project with no theme module yet uses the starter defaults
  (leave `tokensCss` out).

## 2. Run the workflow

Run the plugin's saved workflow **`mendix-agentic:design-options`** (`/mendix-agentic:design-options`)
with these args (full shape and defaults: `reference/workflow-args.md`):

```json
{ "ticket": "TT-812", "element": "Orders list filter bar",
  "brief": "<the element, who uses it, what is wrong today, in plain words>",
  "mustDo": ["..."], "constraints": ["<decisions already in the plan>"],
  "readFirst": ["work/plans/TT-812.md", "<mirror screen file>"],
  "projectFacts": "<what settings.mjs review printed>",
  "tokensCss": ":root { --app-… }", "count": 4 }
```

Pass `directions` (3–5 short strings) instead of `count` when Josh already named the takes he wants
compared. The run is in the background; wait for its result, do not poll. It returns one design per
direction (markup, CSS, a small script, Good / Watch out / Size, build notes, accessibility notes),
an independent check of each against the project's screen rules, and a "today" baseline mockup.

If fewer than 3 designs come back, say which were dropped and rerun once; do not build a page from 2.

## 3. Build and open the page

Workflow scripts cannot write files, so the main session does:

1. Write the workflow's returned object to `work/design-options/<TICKET>-<element-kebab>.json`, adding
   a `page` key: `title` (a name, like "TT-812 Order filters"), `heading` (the question being
   decided), `lede`, `problem` and `mustDo` (short bullet lists), `tokensCss`, `date`.
2. Build it:
   `node "${CLAUDE_PLUGIN_ROOT}/skills/design-options/scripts/build-page.mjs" <that .json> work/design-options/<TICKET>-<element-kebab>.html`
3. Open it: `Start-Process "<full path to the .html>"`.
4. Tell Josh the full path, and in three lines or fewer: the options by letter and name, and any
   option the rules check flagged.

The page follows Josh's artifact rule: a local file, opened in his browser, never published. It
shows the brief, the "today" baseline, one plate per option (working mockup in the app's own look,
Good / Watch out / Size, rule notes, "How it would be built"), a stacked or side-by-side toggle, an
at-a-glance table, and a "Copy my pick" box. Page layout and design choices: `reference/page.md`.

## 4. Record the pick

When Josh picks (a letter, a mix, or "none of these"):

- Add an entry to the plan's **Decision log**:
  - **Decision:** Option X, *title*, for *element* (plus any changes he asked for).
  - **Why:** his reason, in his words.
  - **Alternatives:** the other options by letter and title, and the page path.
  - **Reversibility:** usually "screen only; easy to change before Gate 4", unless the pick adds
    entities, attributes or flows.
- Update **Requirements** and **Documents this touches** if the pick adds anything (new holder
  attributes, a new `ACT_` flow, theme classes in the theme module). The chosen option's build
  notes and new classes are the starting point.
- "None of these": ask what was missing, then rerun with `directions` that cover it.
- Set **Status** to say the design is picked and where the page is.

Then carry on with Gate 2. The chosen mockup is a sketch for Gate 3 (mirror) and Gate 4, not a spec:
Gate 4 still builds with the page and styling chapters of `studio-pro-authoring`.

## Manual steps for Josh

Only the pick. Nothing in this skill touches Studio Pro.

## Checks (report each as passed / failed / not run)

1. Workflow returned at least 3 designs (name any dropped).
2. `build-page.mjs` printed `passed  page written` (quote the line). Its lint line lists mockup
   slips (Atlas-looking classes, inline styles, raw colours, unscoped CSS); those show on the page.
3. Page opened with `Start-Process` (not run if the command failed; give the path anyway).
4. Josh's pick is in the plan's decision log, and Requirements / Documents are updated where the
   pick needs it.
