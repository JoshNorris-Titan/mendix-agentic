---
name: gate-1-understand
description: Gate 1 of the mendix-agentic workflow — before touching anything, say back what the work will change in plain language with zero technical detail, on one local page that also shows a true-to-life design of the part of the screen that changes (when a user sees the change) and the open questions; rebuild that page from Josh's answers until he approves. Use in a mendix-agentic workspace whenever a piece of work starts (a ticket key, "take my next ticket", a change described in prose, a bug report), or when Josh says "gate 1". In such a workspace this is Gate 1, in place of the personal gate-1 skill.
---

# Gate 1 — understand, design and ask

This is the suite's Gate 1 and **the original** of the shared wording below. Josh's personal
`gate-1` skill (for his non-Mendix repos) carries the same core between the same two markers. A
change to the core is made here first, released, then copied there word for word; the suite's
tests compare the two whenever the personal copy is on the machine (`test/gate-1-core.test.mjs`).
In a Mendix workspace the core's "say" means: on the Gate 1 page (below), never only in chat.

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

## The six gates

Every project runs the same six gates, numbered the same way: **1** understand (with the design
and the questions), **2** plan, **3** build, **4** review, **5** prove, **6** summary. Gates 1, 2 and
6 stop for Josh; 3, 4 and 5 run on. Call them by these numbers and names in every project.

## In a Mendix workspace

- **How it works today** means the live model over the connection (read-only tools only) and the
  project's own rules files (`workflow.rules` in `.claude/mendix-project.json`). Nothing is
  written to the model, the checkout or the workspace before approval, except what this skill
  writes under `work/gate-1/` (the page, its JSON and the compiled theme).
- **A ticket from the board** (`next-task`'s Jira path), or a task from the project's list (`next-task`), is
  read in full, comments included, before anything is said.
- **Bug or feature, visible or not.** Decide from the reading whether the work changes **what a user
  sees** (a screen, a popup, a message, a menu, a document they open). Only then is there a design.
  A background-only change (a scheduled event, a data clean-up, an integration, a permission rule
  with no new screen) gets the page without a design.

## The design level: ask before Gate 1 on a visible change

When the work changes what a user sees and Josh's request names no design level ("level 2",
"just design what I said", "go wide"), ask in **one chat line** before building anything, with your
recommendation and why, then wait:

> Design level for TT-812? 1 = exactly what you described, 2 = three or four from me,
> 3 = 2–4 helpers, 6–8 designs, 4 = 5–7 helpers, 10–15 designs. I'd go 2: the layout is open but small.

| Level | Who draws | Designs |
|---|---|---|
| 1 | the main session | one: exactly what Josh described |
| 2 | the main session, no helper agents | three or four genuinely different takes |
| 3 | `mendix-agentic:design-options`, 2–4 helper agents | six to eight |
| 4 | `mendix-agentic:design-options`, 5–7 helper agents | ten to fifteen |

Recommend 1 when Josh described the screen precisely or the change is a small addition to an
existing screen; 2 for most visible work; 3 or 4 only when the screen is new, central or contested.
A background-only change skips the question.

## Draw the design: one-to-one with the real app

A design shows **only the part of the screen that changes**, in place, with a slim edge of its
surroundings (the heading above, the neighbouring widgets), and it is meant to be indistinguishable
from the running app, not a mockup:

1. **Compile the app's theme** into the workspace (reads the checkout, writes only the `--out` file):
   `node "<suite>/skills/studio-pro-authoring/scripts/compile-theme.mjs" --checkout "<checkout>" --module <theme module> --version <studioProVersion> --out work/gate-1/theme.css`
   (`<suite>` is two folders up from this skill's base directory; the checkout and Studio Pro version
   come from `.claude/mendix-project.json`; the theme module is the app's own one under
   `themesource/`). If it can't run (no Studio Pro of that version, the app never built), say so on
   the page in one plain line and use the last build's `deployment/web/theme.compiled.css` read-only
   instead, or draw without the design and ask Josh.
2. **Write the markup Mendix renders** for each widget the build will use, from
   `reference/widget-markup.md`: the same elements, classes (the widget's own classes where the
   reference puts them, around the compiled part `mx-name-{Name} {Class} {design-property classes}`)
   and attributes, so the compiled theme styles it exactly as in the app.
   Read the live page for the widget names, classes and layout around the change. A widget the
   reference doesn't cover: read its `.mjs` under `deployment/web/widgets/`.
3. **Realistic data**: names, numbers, dates and lengths the app's users really see, including the
   hard case (many rows, a long name, an empty list) when that is what the design is about.
4. **Working clicks**: tabs, group boxes, combo boxes, popups and show/hide work through the page's
   built-in helpers (`reference/page.md`); anything else is a small script.
5. Mark what changes with `data-g1-changed`. At level 2, each design is a real alternative (where it
   lives, how a person finds it, how much it asks of them), not a recolour.

At levels 3–4, run `mendix-agentic:design-options` with the level; it returns the designs in this same
form.

## The Gate 1 page — always, in every project

Gate 1's output is always one local page: `work/gate-1/<TICKET>.html` in the workspace (no ticket: a
short kebab-case name), built from `work/gate-1/<TICKET>.json`, which is written first and kept
beside it (it is Gate 1's record: Gate 2 reads the approval from it):

`node "<suite>/skills/gate-1-understand/scripts/build-gate1-page.mjs" work/gate-1/<TICKET>.json work/gate-1/<TICKET>.html --theme work/gate-1/theme.css --web "<checkout>/deployment/web"`

(add `--css <widget .css>` for each pluggable widget with its own stylesheet; leave `--theme` and
`--web` out when there is no design). Open it with `Start-Process "<full path>"`, give the full path
in the reply, and stop. The JSON shape and what the page does are in `reference/page.md`. The page
carries, in order:

- the **bug-or-feature** label and the plain-language **summary** (the core rules above: no file,
  widget, page or flow names, nothing technical);
- **"Where my reading has moved"** when it has;
- **what changes outside the workspace** (cloud settings, other systems, people to tell), when
  anything does;
- **what goes away**, when the work deletes, renames or moves part of the app: say it plainly (a
  screen, a step, a whole area of the app), and that whatever else used it is either removed too
  (nothing needs it any more) or kept and fixed. The exact list is in the Gate 2 plan;
- **settled so far** (from round 2);
- the **design(s)**, only for a visible change: each selectable with its own notes box;
- the **open questions**: each with radio options, the recommended one preselected and labelled, a
  "Not sure, ticket it" option and its own comment box;
- one **Copy answers** button that copies every pick, comment and note as plain text.

Self-contained (one HTML file, Google Fonts the only outside load), light and dark themes, readable
on a phone. The reply in chat is the path and one line on what is open; the summary itself lives on
the page.

## The answer loop: one page, rebuilt until approved

Josh pastes the copied answers back. Then rewrite **the same JSON and the same page file** and open
it again:

- `round` goes up by one.
- **Designs**: if Josh picked one or left design notes, keep only the one design you believe he
  described, with his notes applied (a mix of two becomes one new design). "None of these" means
  ask what was missing, then draw again at the same level. Keep its build notes for Gate 2.
- **Questions**: drop every answered one; add any new sub-question an answer raised (with a
  recommendation, as before). "Not sure, ticket it" is settled as "ticket it": the plan at Gate 2
  lists it as a follow-up to file where the project tracks work.
- **Settled so far**: one short line per decision (topic and answer), kept across rounds.
- Rewrite the summary where an answer changed it, and say so in "Where my reading has moved".

Repeat until nothing is open. Then the page offers the approval choice (it does so by itself when
there are no questions and at most one design): **Approved**, **Approved, auto-approve**, or **Not
yet** with a comment. "Not yet" is another round. Approval given in chat ("approved", "go") counts
the same as on the page.

**Record the approval in the JSON.** When Josh approves, whether by the page's copied answers or
typed in chat, write the top-level field `"approval"` into `work/gate-1/<TICKET>.json` and rebuild
the page once more (it then shows the approval instead of the choice):

```json
"approval": { "answer": "approved", "round": 3, "at": "2026-11-13T17:40:00Z" }
```

- `answer`: `"approved"` (Approved) or `"approved-auto-approve"` (Approved, auto-approve).
- `round`: the round he approved in. `at`: when, as an ISO date.

No `approval` field means not approved. The builder refuses any other shape, and refuses a recorded
approval while a question or a design choice is still open. This field is what Gate 2 reads (it
falls back to Josh's words in chat if the field is missing).

## Auto-approve

If Josh's approval says **auto-approve** (the page's "Approved, auto-approve", or the word in his
approval message), record `"answer": "approved-auto-approve"` in the JSON's `approval`; Gate 2 reads that and
writes the line `Auto-approve: yes` under **What Josh approved at Gate 1** in the plan file
(otherwise `Auto-approve: no`). With it, Gate 2's plan goes through
without a stop and the review level takes Claude's recommendation, unless the plan finds something
Gate 1 never mentioned (who can see or change what, data being deleted, a design that can't be built
as approved); then Gate 2 stops for Josh as usual. Auto-approve is given only at Gate 1 approval,
never inferred.

## What Gate 2 gets

The approved summary goes into the plan file under **What Josh approved at Gate 1**, unchanged, with
the `Auto-approve:` line, the settled list, and the path of `work/gate-1/<TICKET>.json`, which keeps
the approved design. Gate 5 (prove) puts the real app's screenshot beside that design and names any
difference.

## What comes after

Gate 2, `mendix-agentic:gate-2-plan`, once Josh approves. The chain is in the workspace's
`CLAUDE.md`.
