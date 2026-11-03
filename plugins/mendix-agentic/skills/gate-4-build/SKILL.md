---
name: gate-4-build
description: Gate 4 of the mendix-agentic workflow — build the approved plan in the Mendix app over the Studio Pro connection, report every choice the build forced (decision report), speak only when blocked, then recommend a review level from what was actually built and wait for Josh's pick (a hands-off run picks and records it) before review. Use when Gate 2 (or Gate 3 once the mirror exists) has been approved, or when Josh says "build it" / "gate 4".
---

# Gate 4 — build it in the app

Gate 2's approval is the go-ahead; this gate needs no approval of its own. It ends when every
document in the plan is built, each has a clean error check, and the decision report goes out.

## Build

- Read `mendix-agentic:studio-pro-authoring` (front page) before the first write, then the one
  chapter for the change in hand.
- **Build only the documents in the plan's list.** Needing another one is a deviation: make the
  call if it is small and obvious, report it, and add it to the plan's documents list.
- Each document ends with `ped_check_errors` filtered to it. One fix attempt after a check; if
  errors remain, stop and report them.
- On 11.15 every write is saved as it lands. A restore point is taken before each write; reverting
  is Josh's step, with Studio Pro closed.
- Segments from the plan go to subagents as planned. Each subagent prompt carries its scope, the
  contract it must honour, what is not its job, and that it may not launch subagents.

## The decision report — this gate's deliverable

Building turns up choices the plan could not settle. **Make the call, then report it.** One entry
each:

- **Decision** — what you did.
- **Why** — what forced it.
- **Alternatives** — what you rejected, and what each would have cost.
- **How to reverse it** — the specific undo, naming the document.

Also report, every time: **deviations from the approved plan**, one line each. A silent choice is
the failure this gate exists to prevent.

## Reporting while building — speak only when blocked

No running commentary. Write to Josh in only three shapes. The heading is a level-1 markdown
heading with nothing above it.

- **Blocked on his decision → `# Questions`.** All open questions in one message: the question,
  his options with a quick explanation of each, your recommendation with a one-line why.
- **Blocked on anything else → `# Next Steps`.** What has to happen for the work to move; if there
  is more than one way forward, explain each.
- **Finished → `# Review level`:** one line saying the build is done and saved, uncommitted, with
  the decision report, then the review level you recommend **from what was actually built**, not
  from the plan: the tier table in `gate-2-plan` step 5 applied to the documents that really
  changed, the highest tier any of them hits, with a one-line why and, at levels 4–5, the angles.
  If Josh picks a level that needs more angles than you named (4 needs 2, 5 needs 3), name the
  missing ones in one line and go on; those angles, not the plan's, are what Gate 5 uses.
  Say so when it differs from the plan's level. **Wait for Josh to pick the level** (his pick
  stands, even below your recommendation), then go to Gate 5 at it.
  - **In a hands-off run** nobody is there to pick: choose the level yourself the same way, write
    it, the why, the angles at levels 4–5 and the plan's level to
    `work/autonomous/<TICKET>-decisions.md`, and go straight
    on. The summary shows it.
  - **A project that sets `"review": { "pickLevel": "plan" }`** in `.claude/mendix-project.json`
    keeps the plan's level with no stop: a one-line finished note, then Gate 5.

If both kinds of block are open, send both headings, `# Questions` first.

Update the plan's **Status** when the gate ends or work pauses.
