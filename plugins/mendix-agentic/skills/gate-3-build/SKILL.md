---
name: gate-3-build
description: Gate 3 of the mendix-agentic workflow — build the approved plan in the Mendix app over the Studio Pro connection, report every choice the build forced (decision report), speak only when blocked, then recommend a review level from what was actually built and wait for Josh's pick (with auto-approve, or in a hands-off run, take the recommendation and record it) before review. Use when Gate 2 has been approved (or auto-approved), or when Josh says "build it" / "gate 3".
---

# Gate 3 — build it in the app

Gate 2's approval is the go-ahead (Gate 1's, when the project leaves out the plan step or Josh
said "auto-approve" and the plan found nothing to stop for); this gate needs no approval of its
own. **No plan file yet** (`work/plans/<TICKET>.md`)? Write it first, as
`mendix-agentic:gate-2-plan` says for a project that leaves out the plan step: the documents list
there is what this gate builds and what Gate 4 checks. It ends when every document in the plan is
built, each has a clean error check, and the decision report goes out.

## Build

- Read `mendix-agentic:studio-pro-authoring` (front page) before the first write, then the one
  chapter for the change in hand.
- **Build only the documents in the plan's list.** Needing another one is a deviation: make the
  call if it is small and obvious, report it, and add it to the plan's documents list.
- **Build the design Josh approved at Gate 1** (the Gate 1 page named in the plan) for every
  screen it shows. Where the app can't match it exactly, build the nearest and name the
  difference in the decision report; Gate 5 puts the real screen beside the design.
- **Before the first change to the theme's styling** (an SCSS file in the checkout), list the
  screens the rules you will change can reach:
  `node "${CLAUDE_PLUGIN_ROOT}/skills/gate-5-prove/scripts/style-reach.mjs" --selector "<selector>"`
  (once per rule; `--class <name>` for a class). Where the project allows running the app
  (`allowRunApp`), take a **before** picture of each listed screen in the running app now, as
  each role the plan names, and keep the paths in the plan's **Status**: Gate 5 takes the after
  pictures and puts them side by side. Where it doesn't, the list is enough.
- Each document ends with `ped_check_errors` filtered to it. One fix attempt after a check; if
  errors remain, stop and report them.
- On 11.15 every write is saved as it lands. A restore point is taken before each write; reverting
  is Josh's step, with Studio Pro closed.
- **Before the first write the suite checks the app and the checkout** (which app the connection
  serves, and that the checkout isn't behind the server). A refusal stops the build: report it
  under `# Next Steps` with the line it gave.
- **Pages:** after each page write the suite reports what the write lost (`studio-pro-authoring`,
  `reference/pages.md`): widgets, captions and what a text's `{1}` shows (`CAPTION`), bindings,
  that `{1}`'s attribute included (`BINDING`), button actions and field events such as on-change
  (`ACTION`), visibility, editability (`EDITABLE`), order and styling. Repair what wasn't meant
  at once. Design properties stripped inside a
  Data grid 2 can't be written back: list them in the report for Josh (page, widget, value).
- **Segments from the plan go to `mendix-agentic:model-builder` subagents.** Before launching
  them, record the documents they may write:
  `node scripts/build-brief.mjs set <Module.Doc> ...`, in this skill's folder (a module name
  stands for its domain model). The suite refuses a builder's write to anything else. Each brief
  carries the segment's scope, its documents, the contract it must honour and what is not its
  job. A builder that reports needing another document is a deviation: if you accept it,
  `build-brief.mjs add <doc>` and send it back; either way it goes in the report. When the
  build is done, `build-brief.mjs clear`.

## The decision report — this gate's deliverable

Building turns up choices the plan could not settle. **Make the call, then report it.** One entry
each:

- **Decision** — what you did.
- **Why** — what forced it.
- **Alternatives** — what you rejected, and what each would have cost.
- **How to reverse it** — the specific undo, naming the document.

Also report, every time: **deviations from the approved plan**, one line each, and **departures
from the design approved at Gate 1**, one line each (a part built differently because the app
can't do it as drawn, a value that differs, anything left out), or "none". A silent choice is the
failure this gate exists to prevent.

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
  missing ones in one line and go on; those angles, not the plan's, are what Gate 4 uses.
  Say so when it differs from the plan's level. **Wait for Josh to pick the level** (his pick
  stands, even below your recommendation), then go to Gate 4 at it.
  - **With auto-approve** (`Auto-approve: yes` in the plan, `gate-2-plan`): don't wait. Take your
    recommendation, write the level, the why and the angles at levels 4–5 to the plan's
    **Status**, say so in the finished line, and go straight on to Gate 4.
  - **In a hands-off run** nobody is there to pick: choose the level yourself the same way, write
    it, the why, the angles at levels 4–5 and the plan's level to
    `work/autonomous/<TICKET>-decisions.md`, with the tier from what was built as a line of its
    own, `**Tier:** <cosmetic | logic | risk surface> — <why>` (Gate 5 reads it), and go straight
    on. A cosmetic line's why says what was touched ("captions only") and never uses a word that
    starts with logic or risk ("logical", "riskless" and "at-risk" count too), not even "no logic": Gate 5
    refuses those. A re-tier to cosmetic is "re-tiered from the higher tier". The summary shows it.

If both kinds of block are open, send both headings, `# Questions` first.

Update the plan's **Status** when the gate ends or work pauses.
