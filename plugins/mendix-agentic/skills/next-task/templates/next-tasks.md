# Next tasks

What to do next on this project, top first. `/next-task` takes the first item under **Queue**
exactly as it stands: it never re-sorts or skips one. A parked item at the top makes it stop and ask.

How this list is filled (by hand, from a board, from another source) is this project's own rule:
the "Next-task list" section of its rule files (`workflow.rules` in `.claude/mendix-project.json`).

One item per line, at the start of the line, under Queue:

    - <id> | <title> | <source> | <note, optional>
    - [parked] <id> | <title> | <source> | <why it waits>
    - [on hold: waiting on the client] <id> | <title> | <source>

- **id**: the item's key (a ticket key, `TASK-12`, anything the project uses).
- **title**: a few plain words.
- **source**: where it came from and where to read it in full (a Jira key, a file path, "Josh, 2026-11-05").
- An indented line under an item is detail for it, not another item.
- An item is parked when it starts with `[parked]` or `[on hold]`, or when "parked" or "on hold"
  appears in its note or in one of its detail lines.

## Queue

- TASK-1 | Replace this line with the first task | by hand
