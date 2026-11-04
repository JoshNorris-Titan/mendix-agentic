---
name: ticket
description: Direct CRUD on the mendix-agentic plan's ticket files (`planning/tickets/`) — the file-based tracker that stands in for Jira. Use when Josh names a specific ticket id, opens a ticket, files a bug, edits a named field (priority, labels, epic, estimate, depends_on), or asks for a list filtered by a filter Josh states. Do NOT use for "what should I work on", "what's next", "where did I leave off", "take the next ticket" — those belong to the `now` skill — or for finishing a ticket — "I'm done", "mark it done", "close it" belong to the `finish` skill, which runs the close-out review a bare status edit skips.
---

# Ticket tracker

Tickets are plain markdown files in `planning/tickets/`, one per ticket, with frontmatter
carrying the fields a tracker needs. `planning/tickets/BACKLOG.md` is a **generated** index —
never edit it by hand; regenerate it instead. How a ticket moves through the board is
in `planning/PLAN.md`; this skill only edits.

All commands run from the repository root:

```
node .claude/skills/ticket/ticket.js <command>
```

## Commands

| Command | What it does |
| --- | --- |
| `list [--status ready] [--epic SPB-001] [--type epic] [--all]` | Open tickets by default; `--all` includes closed |
| `show SPB-008` | Print one ticket in full |
| `new --title "..." [flags]` | Create a ticket, assign the next id, re-index |
| `set SPB-008 status=in-progress` | Change fields, re-index |
| `index` | Rebuild `planning/tickets/BACKLOG.md` |
| `validate` | Check ids, enums, epic links, dependencies, cycles |

`new` flags: `--type`, `--status`, `--priority`, `--epic`, `--estimate`, `--labels a,b`,
`--depends-on SPB-002,SPB-003`, `--requested-by name`, `--context "..."`.

`new` and `set` re-index automatically. Run `index` by hand only after editing a
ticket file directly.

## Fields

| Field | Values |
| --- | --- |
| `type` | `epic` · `story` · `task` · `bug` · `spike` · `chore` |
| `status` | `backlog` · `ready` · `in-progress` · `in-review` · `blocked` · `done` · `cancelled` |
| `priority` | `P0` (drop everything) · `P1` · `P2` · `P3` (someday) |
| `estimate` | `S` · `M` · `L` · `XL` — a size, not a forecast; `XL` means split it |
| `epic` | The id of a ticket whose `type` is `epic` |
| `depends_on` | Ticket ids that must close first — this is what blocks a start |
| `requested_by` | Who asked, if someone other than Josh did |

## Creating a good ticket

`new` writes the frontmatter and a skeleton body. The body is the ticket; fill it in:

- **Context** — why this exists and what happens if it isn't done, written for someone
  who has forgotten everything. If a decision is behind it, the reasoning, not just the
  conclusion.
- **Acceptance criteria** — checkboxes, each observably true when finished, each
  verifiable by someone else without asking. If you can't write them, it's an epic or a
  spike, not a task, and it stays `backlog`.
- **Notes** — links, what it's blocked on, options rejected, spike findings, and later
  the evidence for each ticked criterion.

Default a new ticket to `backlog`. Set it `ready` only when the criteria are written
and the dependencies are closed. Put it under the right epic; a later epic's work goes
in that epic as `backlog`, not pulled forward.

## Conventions

- **One ticket per shippable change.** If it can't be described by acceptance
  criteria, it's an epic and needs splitting.
- **Don't delete tickets.** `status=cancelled` with the reason in Notes.
- **Titles avoid colons** — the frontmatter parser is deliberately simple. Use an em
  dash instead.
- **`blocked` needs a reason in Notes.** `validate` fails without one.

## Gotchas

- `BACKLOG.md` is derived. If it disagrees with the ticket files, the ticket files win
  — run `index`.
- Editing a ticket file directly is fine and expected, but the index won't
  refresh. Run `index` after.
- `validate` fails a ticket marked `done` whose dependencies are still open. That's
  usually a real ordering mistake, not a false positive.
- Ids come from a persisted high-water mark in `planning/tickets/.next-id`, so deleting a file
  won't reuse its id — but cancel rather than delete anyway.
