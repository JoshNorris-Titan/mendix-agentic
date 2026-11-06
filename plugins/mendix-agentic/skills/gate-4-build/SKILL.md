---
name: gate-4-build
description: Gate 4 of the mendix-agentic workflow — build the approved plan in the Mendix app over the Studio Pro connection, report every choice the build forced (decision report), speak only when blocked, then recommend a review level from what was actually built and wait for Josh's pick (a hands-off run picks and records it) before review. Use when Gate 2 (or Gate 3 once the mirror exists) has been approved, or when Josh says "build it" / "gate 4".
---

# Gate 4 — build it in the app

Gate 2's approval is the go-ahead (Gate 1's, when the project leaves out the plan step); this gate
needs no approval of its own. **No plan file yet** (`work/plans/<TICKET>.md`)? Write it first, as
`mendix-agentic:gate-2-plan` says for a project that leaves out the plan step: the documents list
there is what this gate builds and what Gate 5 checks. It ends when every
document in the plan is built, each has a clean error check, and the decision report goes out.

**After an approved mirror (Gate 3), the mirror's background check is already running**: Gate 3's
*After approval* starts `npm run gate` in the background. If it wasn't started
(`node scripts/verify.mjs --status gate` in the mirror says NONE, or STALE), start it now in the
background and carry on; Gate 6 reads it.

## Build

- Read `mendix-agentic:studio-pro-authoring` (front page) before the first write, then the one
  chapter for the change in hand.
- **Build only the documents in the plan's list.** Needing another one is a deviation: make the
  call if it is small and obvious, report it, and add it to the plan's documents list.
- Each document ends with `ped_check_errors` filtered to it. One fix attempt after a check; if
  errors remain, stop and report them.
- On 11.15 every write is saved as it lands. A restore point is taken before each write; reverting
  is Josh's step, with Studio Pro closed.
- **Before the first write the suite checks the app and the checkout** (which app the connection
  serves, and that the checkout isn't behind the server). A refusal stops the build: report it
  under `# Next Steps` with the line it gave. A project that set `preflight.whenBehind: "warn"`
  gets a warning instead; say so in the report.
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

Also report, every time: **deviations from the approved plan**, one line each. A silent choice is
the failure this gate exists to prevent.

**Every page carried in from the mirror gets a port report** in the decision report. In the mirror,
`npm run port:report -- <Module.Page>` prints it from that page's latest port run: how it ran (mode
and why, applied and verified or not), its warnings, and what can't be reverted exactly. Copy it in
as printed and fill in its last line, the **departures from the mirror Josh approved at Gate 3**, one
line each (a part built by hand because the port refused it, a value that differs, anything left
out), or "none". The steps of a port are in the mirror's `docs/port-procedure.md`.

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
