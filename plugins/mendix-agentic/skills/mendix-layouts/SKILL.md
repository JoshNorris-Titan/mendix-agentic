---
name: mendix-layouts
description: Create or change a Mendix layout when authoring goes through the Studio Pro MCP server before 11.16, which cannot create, read or edit a layout. Claude builds a temporary scaffold page holding the layout's exact widget tree, with a marker text wherever a placeholder goes, and wires every button in it to a NAV_ microflow Claude can edit later; Josh creates the layout in Studio Pro, pastes the tree in, and swaps the markers for placeholders. Use whenever a change needs a new layout (OrionX_Theme.Layout_*, <Theme>.Layout_*), a change to an existing layout's structure, or a sidebar/menu inside a layout.
---

# Building Mendix layouts through the MCP server

**Studio Pro 11.16, 11.17 and 11.18: don't use this protocol.** There Claude creates and changes layouts itself over the
connection: on 11.16 with `ped_create_document` and `ped_update_document` (the calls that worked, whole: `reference/full-layout-11.16.md`; what was
seen: `studio-pro-authoring/reference/tested-limits.md`, *A full layout on 11.16.0 and 11.16.1*), from 11.17 with a script (`studio-pro-authoring/reference/studio-pro-11.17.md`,
*Layouts and snippets*). Everything below is for 11.12 to 11.15; steps 1 and 2 (the spec first, buttons that call `NAV_` flows)
are good practice on every version.

## Why this exists

The Studio Pro MCP server cannot touch layouts (11.15.0):

| Tool | `Pages$Layout` |
|---|---|
| `ped_create_document` | **refused** on create |
| `ped_read_document`, `ped_find_document` | **rejected**: "No API registered for unit type 'Pages$Layout'" |
| `ped_list_folder` | **works**: lists them with type `Pages$Layout` |
| `ped_check_errors` | **works** by name |

On 11.15 a layout is on disk the moment Josh saves it, so it CAN be read from disk:
`node "${CLAUDE_PLUGIN_ROOT}/skills/studio-pro-authoring/scripts/read-unit.mjs" --layout <Module.Layout>`
(`--expect <spec.json>` compares it with a spec). Use that to review Josh's work.

Hand-building a layout from a written spec takes several review rounds (first used on Ameristar
Orion X, 2026-10-23: two rounds and a restart). The protocol below turns it into one paste.

## The protocol

### 1. Spec first
The layout's widget tree, names, classes and render modes come from one place: the plan, built
from the design Josh approved. Placeholder names
must not be Mendix reserved words: **`Context` is reserved** (use e.g. `TopbarEnd`); check any
other generic word before it reaches Josh. If the plan uses a name Studio Pro will refuse,
rename it in the plan (and for every page that fills it) first.

### 2. Navigation buttons call NAV_ microflows, never pages
Up to 11.15 a layout can't be edited over the connection afterwards, so anything in it that points at a
document must point at something Claude CAN edit later (from 11.16 the reason is the per-role visibility below). For every button in the layout (sidebar
items, top-bar links):
- create `Main.NAV_<Layout area>_<Item>` (e.g. `Main.NAV_Sidebar_Processing`): for now just
  start → end, Documentation naming the page it will open;
- allowed roles = the roles that should see the item (Mendix hides a button whose microflow the
  user may not run, so this is also the per-role visibility);
- the button calls it (`formValidations: "None"`).
When each target page is built, its builder adds the Show page activity to that NAV_ flow. The
layout itself is never touched again. Cost: one server round trip per click; no active-item
highlight (a layout can't know the page; a Navigation tree widget would, at the cost of styling
work and any per-item extras like counts).

### 3. Build the scaffold page
One temporary page per layout, in the layout's module, at its root:
`<Module>.Scaffold<LayoutName>_View`, on the module's plainest layout, no allowed roles,
Documentation "TEMPORARY scaffold for building <Module>.Layout_<X> by copy-paste. Delete once
the layout is built." Its content is ONE top container named as the layout's root (e.g.
`cntShell`) holding the whole tree:
- widget names, classes and render modes exactly as the spec; design properties `{}`, Style empty;
- the skip link (`btnSkipToMain`, copied from the theme's existing main layout) as the FIRST child;
- **wherever a placeholder goes, a Text widget `txtPlaceholder<Name>` reading
  `Put placeholder here named <Name>`**, and nothing else at that spot (a page cannot hold a
  placeholder);
- literal texts as the design shows them (case included; check whether the theme transforms case).
`ped_check_errors` on the page and every NAV_ flow.

### 4. Josh's steps (give him these, numbered, per layout)
1. In Studio Pro, create a new **Responsive** layout in `<Module>` named `Layout_<X>`.
2. Open `<Module>.Scaffold<X>_View`, select its top container (`cntShell`), copy.
3. In the new layout, delete its default content except the `Main` placeholder; paste.
4. For each `Put placeholder here named <Name>` text: put a placeholder named `<Name>` in its
   place (drag the default `Main` placeholder into the Main spot), then delete the text.
5. Check the layout shows no errors; tell Claude.

### 5. Review from disk, then clean up
Read the layout from disk (above) and compare it with the spec, widget by widget: names,
classes, render modes, placeholder names and positions, button actions. Report what's left as
a short checklist (`ped_check_errors` by layout name also works). When it matches, Josh deletes the
scaffold page (the connection has no delete, 11.15.0), and Claude
records the layout in the plan.

Proven on Ameristar Orion X (2026-10-23, 11.15.0): copy-paste of a scaffold page's top container
into a new Responsive layout keeps every widget name, class, render mode, caption and button action
(15 sidebar NAV_ calls and a nanoflow skip-link call), first time.

## Never
- Point a layout button straight at a page that doesn't exist yet, or at all, when the layout
  can't be revisited cheaply: use the NAV_ flow.
- Ask Josh to build a layout from prose alone.
- Edit the layout's file on disk.
