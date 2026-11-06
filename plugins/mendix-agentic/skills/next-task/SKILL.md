---
name: next-task
description: Take the next task in a mendix-agentic workspace — the first item on the list the project keeps (filled by the project's own rules), or, for a project whose list is its Jira board, the top To Do ticket through next-ticket — read it in full and start it at Gate 1. Never edits an outside board. Use when Josh says "/next-task", "next task", "take the next task", "what's next on the list", or "pick up the next one" in a Mendix workspace.
---

# Next task — take the top of the project's list

Each project keeps its own list of what to do next, and its own rules for how that list is filled.
This skill only takes the top of it. The settings are in `.claude/mendix-project.json`:

| Setting | What it is |
| --- | --- |
| `nextTask.from` | `"list"` (default): the list file below. `"jira"`: the list is the project's Jira board, and this skill hands over to `mendix-agentic:next-ticket` |
| `nextTask.list` | the list file, relative to the workspace (default `docs/next-tasks.md`); its shape is `templates/next-tasks.md` in this skill |

## 1. Read the list

```
node "${CLAUDE_PLUGIN_ROOT}/skills/next-task/scripts/next-task.mjs"
```

It prints the list's items in order, the top one, the project's fill rules (every section of its rule
files whose heading names the next-task list, e.g. `## Next-task list`), and a `stop`:

- **`jira`**: say the `message` line, then run `mendix-agentic:next-ticket` and let it do the rest.
- **`missing`** or **`empty`**: say the `message` in one line and stop. Don't make the list, and
  don't go looking for work elsewhere. (To start one, Josh copies the template; see the README.)
- **`parked`**: the top item is parked or on hold. Say the `message` and stop. Don't start it, and
  don't take the second item; Josh decides.
- **`no-project`** / **`error`**: say the `message` and stop.
- **none** (`stop: null`): carry on with `top`.

## 2. Follow the fill rules

`fillRules` is the project's own text on how its list is filled (for example "before taking one,
add every TT ticket assigned to Josh in To Do that isn't on the list yet, at the bottom"). Do what
it says before taking, then read the list again (step 1). Filling means writing **this list file
only**. Reading a board or another source to fill it is fine; changing anything there is not. No
fill rules: the list is kept by hand; take it as it stands.

## 3. Read it

The top item's `source` says where it is written up: a Jira key (read it with `getJiraIssue`,
comments included, connected as in `next-ticket` step 1; read-only), a ticket file, a document.
Also look for anything the workspace already holds on it: a plan file (`work/plans/<id>.md`), a
handoff, memory, its indented detail lines in the list. A note anywhere that says it is **parked or
on hold** means: say that, and stop, as in step 1.

## 4. Start it

One line: id, title, source (a link for a Jira key: `https://<jira.site>/browse/<KEY>`). Then run
`mendix-agentic:gate-1-understand` on it.

## Never

- Re-sort the list or skip the top item, by priority, age, size or your own judgment. The first
  item is what the project put at the top.
- Move, reorder or remove an item when taking it, unless the project's fill rules say to. The list
  is the project's.
- Edit an outside board: no status change, assignment, comment or edit on a Jira ticket or any
  other tracker. Gate 7 is the only place the suite posts to a ticket.
- Start building. Taking a task enters it at Gate 1, like any other request.
