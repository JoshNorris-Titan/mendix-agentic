# Tickets

This directory is the project's issue tracker. It replaces Jira with plain files,
for the same reason the rest of this project prefers plain files: they are readable
without a tool, editable by hand, greppable, and they survive whatever happens to
anyone's SaaS subscription.

This file covers the **files and tooling**. How a ticket moves — the loop, the ready
gate, the WIP limit, what happens at close-out — is in `PLAN.md`, and only there.

## How it works

- **One markdown file per ticket**, named `SPB-<id>-<slug>.md`. Frontmatter carries
  the tracker fields; the body carries the actual thinking.
- **`BACKLOG.md` is generated.** It is the board view — status counts, what's in
  flight, what's ready, everything grouped by epic. Never edit it by hand. If it
  disagrees with the ticket files, the ticket files win.
- **Three skills drive it.** `now` picks work, `finish` closes it, `ticket` edits it.
  They sit at the repository root, in `.claude/skills/`, and read this folder. Run them
  from the repository root.

```
node .claude/skills/now/now.js
node .claude/skills/ticket/ticket.js new --title "Fix the leaderboard tie order" --type bug --priority P1
node .claude/skills/ticket/ticket.js set SPB-008 status=in-progress
node .claude/skills/finish/finish.js SPB-008
node .claude/skills/ticket/ticket.js validate
```

## Fields

| Field | Values |
| --- | --- |
| `type` | `epic` · `story` · `task` · `bug` · `spike` · `chore` |
| `status` | `backlog` · `ready` · `in-progress` · `in-review` · `blocked` · `done` · `cancelled` |
| `priority` | `P0` (drop everything) · `P1` · `P2` · `P3` (someday) |
| `estimate` | `S` · `M` · `L` · `XL` — a size, not a forecast. `XL` means split it |
| `epic` | The id of a ticket whose `type` is `epic` |
| `depends_on` | Ticket ids that must close first. This is what blocks a start |
| `requested_by` | Who asked, if someone other than Josh did |

Statuses, briefly — `PLAN.md` has the rules:

- **backlog** — captured, not yet specified well enough to start.
- **ready** — acceptance criteria written and dependencies closed. Startable without
  asking a question.
- **in-progress** — actively being worked. One at a time.
- **in-review** — built; acceptance criteria being verified with evidence.
- **blocked** — say what on, in Notes. `validate` fails a blocked ticket with no Notes.
- **done** — every acceptance box ticked. The tool refuses otherwise.
- **cancelled** — not doing it, with a reason in Notes. Never delete.

## Conventions

- Write the **Context** section for someone who has forgotten everything. A pregnancy is
  long, and the reason behind a decision decays faster than the code.
- **Acceptance criteria are checkboxes**, written before the work starts. If you can't
  write them, it's an epic or a spike, not a task.
- **Evidence goes in Notes.** When a criterion is ticked, the line that proves it —
  command run, output, screenshot path — goes in Notes so a later reader can check.
- **Don't delete tickets.** Set `status=cancelled` and say why. Ids come from a
  persisted high-water mark, so deleting can't reuse an id, but a deleted ticket is a
  hole in the record where a cancelled one is a decision.
- **Avoid colons in titles** — the frontmatter parser is deliberately simple. Use an
  em dash.
- **Retros live in the epic.** When an epic closes, its retro goes in that epic
  ticket's own Notes. A retro that lives only in a chat transcript may as well not
  have happened.
- Run `validate` before trusting the board. It catches broken epic links, unknown
  statuses, dependency cycles, and tickets marked done whose dependencies are still
  open.

## Why this shape

**One file per ticket, not one big file.** A single `tickets.md` is easier to skim
and much worse to edit — every change touches the same lines, and a ticket's detail
has nowhere to live. Per-file keeps each ticket's context intact and makes `grep`
genuinely useful.

**A generated index instead of a hand-maintained one.** Any index that has to be
updated by hand eventually disagrees with reality, and then nobody trusts it. This
one is derived, so it cannot drift.

**Sizes, not points, and no clock.** There is no velocity to measure, no sprint to
fill, and no deadline to track against. `S`/`M`/`L`/`XL` exists only to flag when
something is secretly an epic.
