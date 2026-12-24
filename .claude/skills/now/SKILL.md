---
name: now
description: Pick up or resume work on the mendix-agentic plan (the SPB tickets in `planning/`) — resume the ticket already in progress, or take the top of the ready queue. Use whenever Josh asks what to work on, what's next, what's left, where Josh left off, where was I, what Josh was doing, or anything Josh can pick up. ALSO use when Josh says "take the next ticket", "start the next one", "pick something up", or asks an agent to begin working. NOT for finishing a ticket — "I'm done", "mark it done", "close it" belong to the `finish` skill.
---

# What should I work on now

Run from the repository root:

```
node .claude/skills/now/now.js
```

That prints the roadmap (epics in dependency order, with the current one marked),
anything in progress with its acceptance criteria, the ready queue in pick order,
health signals, and a `NEXT:` line naming the single recommended ticket. The script
already applied the pick order from `planning/PLAN.md` — priority, then spikes, then current
epic, then id — so don't re-derive it.

A `WARN` line saying Studio Pro releases have no row in the version table means Mendix has put
one out that the suite isn't proven on. Pass it on in one line. If no open ticket covers it, offer
to file one (`planning/new-studio-pro-release.md` says what it holds); don't start or install anything.
The line comes from a saved answer, refreshed in the background once a day, so a new release shows
from the run after the refresh, and nothing shows when it has never been read.

## If something is in progress

This is the normal case. Report where it stands: which acceptance criteria are ticked,
which remain, and what the next concrete step is. Then continue that work. Don't start
anything new; the WIP limit is one.

If it's `in-review`, the remaining work is verification — evidence for each criterion
recorded in Notes — then the `finish` skill.

## If nothing is in progress

Recommend the `NEXT:` ticket and say in one line why it's that one. Check its Context
and acceptance criteria are actually specific enough to start; if they aren't, it isn't
ready, whatever its status says — move it back to `backlog` and pick the next.

**If Josh asked what's next** — recommend and stop. Josh decides.

**If Josh asked to take or start it** (or asked an agent to begin work) — move it and
begin:

```
node .claude/skills/ticket/ticket.js set SPB-0XX status=in-progress
```

Then read the ticket in full, read any decision record it depends on, and work it.
Tick acceptance criteria in the file as they become true.

If the top ticket is from a later epic than the current one, that's allowed, but say
so and put a one-line reason in its Notes.

## If `ready` is dry

This is the most important signal the script emits: the project is about to stall.
Don't paper over it by starting something from `backlog`. Say the queue is empty and
groom instead — take the current epic's backlog stubs, write acceptance criteria for
the ones that are next, and move them to `ready`. A ticket reaches `ready` only when
its acceptance criteria are written and its dependencies are closed.

## Mid-flight

Work rarely ends tidily. If while working a ticket you hit any of these, act now rather
than at close-out (details in `planning/PLAN.md` under *Mid-flight*):

- **A decision is needed.** Two-way door: decide it, note it in the ticket. One-way
  door: write a provisional record in `planning/decisions/` or move the ticket to `blocked`
  with the reason in Notes.
- **A recorded assumption is falsified.** Write the superseding decision record now.
- **Scope grew.** Split: carve out the closeable part, file the rest as a new ticket.
- **Discovered work.** File it immediately with the `ticket` skill — don't hold it in
  your head until close-out.

## Gotchas

- Ticket files edited by hand don't re-index. Run `ticket.js index` after.
- WIP above one is a real warning, not a nag. The exception is a ticket genuinely
  blocked on something external — never "I got bored."
- A ticket in `ready` with no acceptance criteria isn't ready. The script flags these.
- Epic `depends_on` is advisory ordering. A ticket's own `depends_on` is what blocks it.
