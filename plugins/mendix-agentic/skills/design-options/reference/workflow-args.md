# design-options workflow: args and result

The script is `plugins/mendix-agentic/workflows/design-options.js`. The plugin loads it from its `workflows/`
folder, so it runs as `/mendix-agentic:design-options` (plugin workflows are namespaced by plugin
name). It cannot read or write files itself; its agents read, the main session writes.

## Args

| Key | Required | Meaning |
|---|---|---|
| `element` | yes | The UI element, in a few words ("Orders list filter bar"). |
| `brief` | yes | Plain description: the screen, who uses it, what is wrong or missing today. |
| `ticket` | no | Ticket id, shown on the page and in the pick text. |
| `mustDo` | no | What any good design must do, one line each. |
| `constraints` | no | Decisions already in the plan that the designs must not reopen. |
| `readFirst` | no | Paths the agents may read: the plan file, the mirror screen, a screenshot. |
| `projectFacts` | no | What `node lib/settings.mjs review` prints in the workspace, word for word. Its House style line picks the screen rules: the starter's for `conventions: "starter"`, otherwise the project's own rule files (named in the facts). Missing: each agent runs it itself. |
| `tokensCss` | no | The project's `:root { --app-… }` block. Without it, the starter's default tokens. |
| `count` | no | 3–5 directions, default 4. Ignored when `directions` is given. |
| `directions` | no | 3–5 short strings naming the takes to compare; skips the directions agent. |
| `today` | no | `false` skips the baseline mockup of how it looks now (default: drawn). |

Pass arrays and objects as real JSON values, not as a JSON-encoded string.

## What runs

1. **Directions** (skipped when `directions` is given): one agent proposes `count` directions that
   differ in interaction or structure, from the smallest change to a bolder rethink.
2. **Design**: one agent per direction, plus one for "today", in parallel. Each gets the brief, the
   screen rules, the project facts, the tokens, its own direction and the names of the others.
   The screen rules are the starter's (no Atlas; flex/grid containers and the project's own
   classes; tokens only; ACT_ buttons; holder objects) only for a starter-style project; any other
   project's designs follow its own rule files. Every project also gets: no snippets, layouts or
   nanoflows; designed empty, loading and error states; WCAG 2.2 AA. A project in standard Mendix
   mode (its facts have a `Widgets: standard Mendix mode` line, from `standardMendixMode: true`)
   designs with Mendix's own widgets: a table is a Data grid 2, and a layout grid, group box or
   other stock widget is never a break, whatever the house style says about widgets.
3. **Check**: as each design finishes, one agent checks it against the same rules and reports
   only real breaks (for a starter-style project Atlas, inline styles, raw colours, unbounded lists,
   default Save buttons; for any other, what its own rule files forbid; on every project contrast
   below AA, unlabelled inputs, colour-only status, keyboard dead ends, unscoped CSS, a build note
   the connection cannot carry out).

Agents are told to read only and write nothing. The connection is reachable from workflow agents
when the session has it; a design agent may read the live page to draw "today".

## Result

```json
{ "ticket": "TT-812", "element": "…",
  "directions": [{ "name": "…", "idea": "…" }],
  "today": { <design> } | null,
  "options": [{ "id": "A", "direction": {…}, "design": { <design> },
                "check": { "verdict": "ok" | "issues" | "not run", "issues": [{ "rule", "detail" }] } }],
  "dropped": ["C Inline editor"] }
```

A design is `{ title, summary, markup, css, script, good[], watchOut[], size, buildNotes[],
newClasses[], a11y[] }`. `markup` goes inside `<div class="app-screen opt-<id>">`, every `css`
selector starts with `.opt-<id>`, and `script` is the body of `function(root)`.

Add the `page` key (see SKILL.md step 3) and save the whole object as the build script's input.
