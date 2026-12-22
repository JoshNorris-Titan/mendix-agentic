# design-options workflow: args and result

The script is `plugins/mendix-agentic/workflows/design-options.js`. The plugin loads it from its
`workflows/` folder, so it runs as `/mendix-agentic:design-options` (plugin workflows are namespaced
by plugin name). It cannot read or write files itself; its agents read, the main session writes.

## Args

| Key | Required | Meaning |
|---|---|---|
| `element` | yes | The part of the screen that changes, in a few words ("Orders list filter bar"). |
| `brief` | yes | Plain description: the screen, who uses it, what is wrong or missing today. |
| `ticket` | no | Ticket id. |
| `level` | no | Design level, `3` (default) or `4`. Levels 1 and 2 are refused: the main session draws those. |
| `agents` | no | Design agents. Level 3: 2–4 (default 3). Level 4: 5–7 (default 6). |
| `designsPerAgent` | no | Designs each agent draws within its direction, 1–3 (default 2). |
| `directions` | no | One short string per agent naming the takes to compare; their count sets `agents` and skips the directions agent. |
| `rerun` | no | `true` redraws only the given `directions` (ones that came back empty): needs `directions`; 1 agent up to the level's top count; the lower bounds don't apply; `firstId` plus the rerun's designs may not pass the level's top count. Must be a boolean. |
| `firstId` | no | Ids start this many letters in; a whole number from 0 (default 0). A rerun passes the first run's `agents` × `designsPerAgent`, which is the highest id index in hand + 1: dropped agents leave gaps (A, B, E, F after the middle of three is dropped), so counting the designs in hand would reuse E and F. |
| `mustDo` | no | What any good design must do, one line each. |
| `constraints` | no | What Josh has already settled, which the designs must not reopen. |
| `readFirst` | no | Paths the agents may read: a saved read-out of the live page, a screenshot. |
| `projectFacts` | no | What `node lib/settings.mjs review` prints in the workspace, word for word. Its House style line picks the screen rules: the starter's for `conventions: "starter"`, otherwise the project's own rule files (named in the facts). Missing: each agent runs it itself. |
| `themeCss` | no | Path to the app's compiled theme (`work/ui-ux-designer/theme.css`); agents search it for the classes they use. |
| `markupGuide` | no | Path to `ui-ux-designer/reference/widget-markup.md` (default: under `${CLAUDE_PLUGIN_ROOT}`). |

The total (`agents` × `designsPerAgent`) must fall in the level's range: 6–8 at level 3, 10–15 at
level 4. A combination outside it is refused with the range named. Pass arrays and objects as real
JSON values, not as a JSON-encoded string.

## What runs

1. **Directions** (skipped when `directions` is given): one agent proposes one direction per design
   agent, differing in interaction or structure, from the smallest change to a bolder rethink.
2. **Design**: one agent per direction, in parallel. Each reads the markup reference and draws
   `designsPerAgent` real variants within its direction, as the HTML the Mendix client renders,
   showing only the part that changes with a slim edge of its surroundings, `data-ux-changed` on
   what changes, realistic data, and working clicks (the page's built-in helpers, or a small
   script). The screen rules are the starter's (no Atlas; flex/grid containers and the project's
   own classes; theme variables only; ACT_ buttons; holder objects) only for a starter-style
   project; any other project's designs follow its own rule files. Every project also gets: no
   snippets, layouts or nanoflows; designed empty, loading and error states; WCAG 2.2 AA. A project
   in standard Mendix mode (its facts have a `Widgets: standard Mendix mode` line, from
   `standardMendixMode: true`) designs with Mendix's own widgets: a table is a Data grid 2, and a
   layout grid, group box or other stock widget is never a break, whatever the house style says.
3. **Check**: as each design agent finishes, one agent checks its designs against the same rules and
   the markup reference, and reports only real breaks (markup Mendix would not render, an invented
   class, a hand-drawn stand-in for a stock widget, nothing marked as changed, contrast below AA,
   unlabelled inputs, colour-only status, keyboard dead ends, a build note the connection cannot
   carry out, and whatever the project's rules forbid).

Agents are told to read only and write nothing. The connection is reachable from workflow agents
when the session has it; a design agent may read the live page for the surrounding edge.

## Result

```json
{ "ticket": "TT-812", "element": "…", "level": 3, "rerun": false, "agents": 3, "designsPerAgent": 2,
  "directions": [{ "name": "…", "idea": "…" }],
  "designs": [{ "id": "A", "agent": 1, "direction": "…", "title": "…", "summary": "…",
                "markup": "…", "script": "…", "css": "…", "frame": { "width": 1024, "pageClass": "…", "minHeight": 420 },
                "good": [], "watchOut": [], "buildNotes": [] }],
  "checks": [{ "direction": "…", "ids": ["A", "B"], "verdict": "ok" | "issues" | "not run",
               "issues": [{ "design": "A", "rule": "…", "detail": "…" }] }],
  "dropped": ["CD Inline editor"] }
```

Each design drops straight into the Designer's page JSON's `designs` list
(`ui-ux-designer/reference/page.md`); `buildNotes` stay out of the page (Josh reads plain words)
and go to the Solution Architect.
