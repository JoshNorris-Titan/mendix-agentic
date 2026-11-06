---
name: gate-1-understand
description: Gate 1 of the mendix-agentic workflow — before touching anything, say back what the work will change in plain language with zero technical detail, then stop and wait for Josh's explicit approval. Use in a mendix-agentic workspace whenever a piece of work starts (a ticket key, "take my next ticket", a change described in prose, a bug report), or when Josh says "gate 1". In such a workspace this is Gate 1, in place of the personal gate-1 skill.
---

# Gate 1 — understand and reflect back

This is the suite's Gate 1 and **the original** of the shared wording below. Josh's personal
`gate-1` skill (for his non-Mendix repos) carries the same core between the same two markers. A
change to the core is made here first, released, then copied there word for word; the suite's
tests compare the two whenever the personal copy is on the machine (`test/gate-1-core.test.mjs`).

<!-- gate-1 core: start -->
The first gate. Before any work, say back what is about to change **in plain language with zero
technical detail**, then stop and wait for approval.

The point is not ceremony. It is that a wrong reading of a request is cheap to fix in a sentence
and expensive to fix in a branch, and that the plainest possible wording is the one that exposes a
wrong reading fastest. Technical language hides misunderstandings; "the approver sees who is
waiting on them before they open anything" does not.

## When it applies

Every request that would change something enters at Gate 1: a ticket id, a milestone ("Start
M3.1"), a feature described in prose, a bug report, or Josh naming the gate directly.

## Before you say anything

Investigate two things, **read-only** — no edits, no branches, no files written:

1. **The thing being asked for.** Read the ticket, milestone or plan entry in full, not just its
   title.
2. **How it works today** — the actual code, model or config, not an assumption about it.

## What to say

Say whether it is a **bug or a feature**. Then explain back the intended result, in plain language
with zero technical detail.

- No file names, function names, table names, entity/page/microflow names, endpoints, flags,
  framework terms or tool names.
- Describe **what will be different for the person using the thing, and why that is the goal.**
- A few sentences. Not a list of steps.
- For a bug: what goes wrong for them today, and what they will see once it is fixed. The
  technical cause belongs in the next gate, not this one.
- If the work is genuinely internal with no user-visible effect, say so plainly and describe the
  intent in plain language anyway — what it makes possible, what it stops going wrong — rather
  than falling back on technical terms because the plain ones are harder to find.

This wording gets reused verbatim at the final gate — the PR body, the change summary — so make it
good.

## When a plan or ticket already exists

**Treat it as a blueprint, not a contract.** A plan written before the work started was written
with less information than you have now, and Josh's plans say so about themselves.

So Gate 1 states **what you actually intend to build**, not what the document said. Where the two
differ — scope you would drop, something you would pull forward from a later milestone, a decision
the plan made that you would now reverse — say so in one plain sentence inside the summary, with
the reason.

A Gate 1 that paraphrases the ticket back is worthless. The value is in your reading of it,
including the parts where your reading has moved.

## Then stop

Stop and wait for **explicit** approval — "yes", "approved", "go", about *this* gate. Silence, a
follow-up question, or approval of something else is not approval.

- **Stopping here with nothing built is the expected outcome of Gate 1**, not a failure to deliver.
- **Questions stop at Gate 1.** If the request turns out to need no change at all, the Gate 1
  explanation *is* the answer. Stop there; do not offer to build anything unless he asks.
- **The opt-out is his to give.** "Skip gates", "no gates", "just do it", or naming a later gate
  directly — honour it and start there.

## If quiet mode is running

Gate 1's summary is a **deliverable, not commentary**. It goes out in full, in its own shape, at
its own moment — never folded into the end-of-work report and never suppressed. Quiet mode governs
the narration between gates, not the gates themselves.
<!-- gate-1 core: end -->

## In a Mendix workspace

- **How it works today** means the live model over the connection (read-only tools only) and the
  project's own rules files (`workflow.rules` in `.claude/mendix-project.json`). Nothing is
  written to the model, the checkout or the workspace before approval, except the Gate 1 page below.
- **A ticket from the board** (`next-ticket`), or a task from the project's list (`next-task`), is
  read in full, comments included, before anything is said.
- **The project's workflow.** Session start says when a project renames steps (`workflow.steps`) or
  leaves one out (`workflow.skip`); run in the workspace,
  `node "<suite>/lib/settings.mjs" steps` prints them (`<suite>` is two folders up from this skill's
  base directory). Call each step by the project's name for it (`workflow.steps.understand`, or
  `workflow.steps.plan` where the project folds this step into its plan step, e.g. `"Gate 1"`).
  When the project leaves out the plan step, say in the summary that approval here is the go-ahead
  for the build. After approval, still run `mendix-agentic:gate-2-plan`: it writes the plan file as
  the build's notes (the review, verify and summary steps read it) and goes straight on, with no stop.

## Where the summary goes

Set by `gate1.output` in `.claude/mendix-project.json`:

- **`"chat"`** (the default): the summary in the reply, with any open questions after it, each with
  your recommendation.
- **`"page"`**: a local page, `work/gate-1/<TICKET>.html` in the workspace (no ticket: a short
  kebab-case name), opened in Josh's browser, with its full path in the reply. The page carries:
  the bug-or-feature label, the summary, a "Where my reading has moved" paragraph when it has,
  what changes outside the workspace, and each open question as radio options with the
  recommended one preselected and labelled, plus a "Not sure, ticket it" option, one free-text
  box, and one **Copy answers** button that copies every answer as plain text (falling back to a
  selected text box when the clipboard is blocked). One self-contained HTML file, light and dark
  themes, readable on a phone. Then stop, as above; Josh pastes the answers back.

Either way, the approved wording goes into the plan file at Gate 2 under **What Josh approved at
Gate 1**, unchanged.

## What comes after

Gate 2, `mendix-agentic:gate-2-plan`, once Josh approves. The chain is in the workspace's
`CLAUDE.md`.
