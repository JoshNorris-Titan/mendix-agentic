# How work happens here

This is the process, not the product. The product is the agentic Mendix suite (the
mendix-agentic plugin, split from mendix-starter) and its rollout to every Mendix project; the
repository's `CLAUDE.md` says what that means. What this file has is the **queue** (`tickets/`) and the rules for how work enters it,
gets picked from it and leaves it. `tickets/README.md` describes the files and tooling.

The process is copied from `norris-family-and-friends`, where it was worked out, by way of
`efird-bean`. When that project improves its process, this one may copy the change, and the
copy is a ticket here like any other.

## The loop

1. **Take.** Run `now`. Resume what's in progress, or take the top of the ready queue
   and move it to `in-progress`. One at a time.
2. **Project Manager** (once Gate 1). A plain-language summary of what will change, on a local page with the
   open questions answerable on it. Work waits for Josh's approval.
3. **Work.** Tick acceptance criteria as they become true. See *Mid-flight* when it
   doesn't go tidily.
4. **Verify.** Move to `in-review`. Every criterion gets evidence in Notes. A cold
   review in a fresh subagent when there's a diff. A local evidence page for Josh when
   the result is something he needs to see.
5. **Reconcile.** Run `finish`: what was discovered, what's now pointless, what in
   `ready` should wait, and which assumptions changed.
6. **Close.** Mark it `done`.

## The roadmap

Being rebuilt. The old roadmap (cloud box research, rehearsal, purchase) and its tickets
were cleared on 2026-11-03 and are in the git history of the archive this
plan moved from (`C:\Users\Josh\code\_local\studio-pro-box`). The new plan is
organised around two goals:

1. **The suite works on every project**: Titan Time, Brookfield, WebCoQuote, Ameristar Orion X.
2. **Every project points at one versioned suite**, picks up its updates, and keeps its own
   rules on top.

Until the new epics are written, file tickets against these goals and leave `epic` empty.

## The queue

```
backlog  →  ready  →  in-progress  →  in-review  →  done
                            ↕
                         blocked
```

**`ready` is the gate.** A ticket is ready when its acceptance criteria are written and its
dependencies are closed.

**Pick order** is priority, then spikes before tasks, then the current epic, then id. `now`
prints the queue in that order and names the top.

**WIP limit is one.** A second slot opens only when the first is genuinely `blocked` on
something external, such as an owner's sign-off.

**There is no clock.** Estimates are sizes (`S`/`M`/`L`/`XL`), and tickets carry no dates.

## Decision rules

**Prove it before rolling it out.** A suite change is proven on the throwaway app or a proof
copy of a project before any real project takes it. When two tickets look equally startable,
take the one that retires risk.

**A suite release is how a project gets a change.** Projects don't receive hand-copied files.
A change goes out as a new plugin version with a changelog entry, and each project moves to it.

**A new Studio Pro release is a ticket, not an automatic install.** `now` says when Mendix has put one out that the
suite has no row for; [new-studio-pro-release.md](new-studio-pro-release.md) takes it from install to a suite release.

**Each project's owner decides that project's rules.** What the suite may change in a project,
which gates it runs, and what a merge into `main` sets off are the project's calls, written in
that project's own rules, not in the suite.

**Josh confirms before any spend.** A licence, a cloud machine, a paid service: the ticket names
the price, and nothing is paid without Josh's go-ahead.

**Deferring a decision requires a named trigger.** "Later" isn't one.

## Mid-flight

- **A decision is needed.** Two-way door: decide it and note it in the ticket. One-way
  door: move the ticket to `blocked` with the reason, or file a decision ticket.
- **A test fails.** That is a result, not a blocker. Record it, and update the page it
  changes. If it closes a route, file what that means for the plan.
- **Scope grew.** Split it. File the rest as a new ticket.
