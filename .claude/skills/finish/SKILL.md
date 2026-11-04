---
name: finish
description: Close out a finished ticket on the mendix-agentic plan (the SPB tickets in `planning/`) — verify it, reconcile the board, then mark it done. Use whenever Josh says a ticket is finished, done, complete, resolved or shipped, or asks to mark it done, close it, or resolve it. Also use when an agent has completed the work on a ticket it took via the `now` skill. Never mark a ticket done with a bare status edit; this review is what files the work that finishing revealed, cancels tickets that are now pointless, and checks the decision records.
---

# Finish a ticket

Finishing work changes what the rest of the queue should be. This skill exists so that
change gets made on purpose rather than drifting. Run from the repository root.

## 1. Verify before anything else

The ticket should be `in-review`. If it's still `in-progress`, move it:

```
node .claude/skills/ticket/ticket.js set SPB-0XX status=in-review
```

Then, for every acceptance criterion, get evidence and write one line in the ticket's
Notes: what was run and what it showed. A test run, a command output, a screenshot
path. "It works" is not evidence. Tick the box only after the evidence exists.

Once version control exists on this project, also run `/code-review` in a fresh session
against the diff — a cold pass, because the session that wrote the code reproduces its
own blind spots. Until then, the evidence lines are the review.

This project has no app, so there's no screen demo. When a ticket's result is
something Josh needs to see (a test outcome, a page, a decision), put the evidence on a
local page, open it in Josh's browser, and wait for his approval before step 2.

If a criterion can't be met, don't quietly untick it. Either split it out into a new
ticket (with a Notes line saying so) or cancel this one with a reason.

## 2. Run the close-out review

```
node .claude/skills/finish/finish.js SPB-0XX
```

That prints what the ticket claimed, its epic and siblings, what it unblocks, the open
tickets most likely affected, and every decision record with its status. Work through
the four questions and **act on each** — this is the part that keeps the board honest.

**Discovered.** Did finishing this reveal work that has no ticket? Create it with the
`ticket` skill. Where it goes:

| The work is… | Goes… |
| --- | --- |
| Part of the same outcome, just unfinished | Same epic, `ready` if criteria are writable now |
| A real problem found on the way, unrelated to this outcome | Same epic if it blocks it, otherwise its own epic, usually `backlog` |
| Something a later epic will need | That epic, `backlog` — don't pull it forward |
| A whole area nobody had considered | A new epic, then tickets under it |

**Invalidated.** Is any open ticket now unnecessary because of how this was solved?
`status=cancelled` with the reason in its Notes. Never delete.

**Deferrable.** Is anything in `ready` no longer worth starting next? Ready work
accumulates from plans made before you knew what you know now. Move it back to
`backlog` with a note on what would make it ready again.

**Assumptions.** Did this work disprove something a decision record assumed? That is
the bar for reopening: write a new record that supersedes the old one, don't edit it.
Did this work *confirm* a `proposed` record — build on it without falsifying it? Then
set that record's status to `accepted` and note which ticket confirmed it.

## 3. Close and report

```
node .claude/skills/ticket/ticket.js set SPB-0XX status=done
```

The tool refuses if any acceptance box is unticked. Then report **what changed on the
board** — tickets created, cancelled, moved, records accepted or superseded — not just
that the ticket closed. If `ready` is now empty, say so loudly; that's the stall signal.

## If the epic is now empty

`finish.js` prints a banner when the epic has no open children left. Then:

- Check the **epic's own** acceptance criteria, not just its children's. An epic can
  have every child done and still not have delivered its outcome. If they aren't met,
  the epic stays open and the gap becomes a ticket.
- Confirm it was exercised against real input — a real Studio Pro on the throwaway app or a
  project's proof copy, a real project after a rollout — and name it.
- **Write the retro into the epic ticket's own Notes.** Four things: what closed, what
  surprised you and whether the signal was there earlier, whether any record in
  `planning/decisions/` needs superseding, and whether `ready` is non-empty going into the
  next epic.
- Groom the next epic: its backlog stubs need acceptance criteria before anything is
  `ready`. Do that now, while the context is fresh, rather than at the next `now`.
- Then close the epic itself with `set ... status=done`.

## Gotchas

- `finish.js` is read-only. It prints; you act.
- A ticket edited by hand (ticking boxes, adding Notes) doesn't re-index. The `set`
  command at the end does.
- Cancelling a ticket that others `depends_on` leaves them blocked forever. Repoint
  or cancel those too, and say so.
