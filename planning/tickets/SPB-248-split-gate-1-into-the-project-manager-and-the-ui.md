---
id: SPB-248
title: Split Gate 1 into the Project Manager and the UI/UX Designer
type: story
status: done
priority: P2
epic: SPB-247
estimate: L
assignee: josh
labels: []
depends_on: [SPB-191, SPB-192]
requested_by: 
---

# SPB-248 — Split Gate 1 into the Project Manager and the UI/UX Designer

## Context

Gate 1 does two jobs on one page. This makes them two skills, `project-manager` and `ui-ux-designer`, each with its own page,
record and approval. See SPB-247 for the roles and what is decided.

## Acceptance criteria

- [x] The Project Manager's page carries the bug-or-feature label, summary, plain-language acceptance criteria and questions, and no designs.
- [x] When the work changes a screen, the design level is still asked in chat, before the Project Manager's page.
- [x] Both pages offer approval together with the answers; a page comes back only when an answer changes the work or Josh asks for a redraw.
- [x] The Designer starts only after the Project Manager is approved, has its own page and rounds, and is skipped with one line when no screen changes.
- [x] The Project Manager's record says whether a screen changes. When it does, or doesn't say, hands-off runs and the suite's model scripts refuse to write until the design is approved too (tested). *(Narrowed by Josh, 2026-12-22: ordinary changes in a session he drives aren't blocked.)*
- [x] Reopening the Project Manager after approval voids the design approval as well (tested).
- [x] Neither page offers auto-approve.
- [x] Design levels 3 and 4 (`design-options`) deliver to the Designer's page.
- [x] A hands-off run still works on its one plan approval, with no design page.

## Notes

- Main pieces: `skills/gate-1-understand`, `skills/design-options` and its workflow, `autonomous/scripts/approvals.mjs`,
  `setup-begin.mjs`, `hooks/require-approval.mjs`, the step list in `lib/settings.mjs`.
- The shared Gate 1 wording between the two markers becomes the Project Manager's; `test/gate-1-core.test.mjs` compares it with the
  personal `gate-1` skill, so that test has to follow the rename (SPB-252).

## Prep (2026-12-22, read-only)

**Proposed records** (settle at the start):
- `work/project-manager/<TICKET>.json` and `.html`: today's shape without designs, plus `criteria` (list), `screenChanges` (true or false) and `designLevel` (1 to 4).
- `work/ui-ux-designer/<TICKET>.json` and `.html`: the designs, its own `round` and `approval`, and the Project Manager round it was
  drawn for. A different round means the design approval no longer counts, which covers the "reopening voids it" criterion.
- The compiled theme and build notes move to the Designer's folder.

**Where approval is read. All of these must learn both folders:**
- `autonomous/scripts/approvals.mjs`: `gate1Dir`, `gate1Status`, `handGate`, `handTicket` (picks the ticket in progress by newest record),
  `ticketWork`, and the refusal wording in `ticketWriteGate` and `writeGate`.
- `autonomous/scripts/setup-begin.mjs` (line 77) keeps its own copy of the "has ticket work started" check. **Safety:** if it or `ticketWork` misses the new
  folders, a new app's setup approval could stay open after ticket work begins. Test both.

**The page:** split `build-gate1-page.mjs` and `gate1-page-parts.mjs` so both pages share one set of parts. `widget-markup.md` goes to the Designer; its path is
hard-coded in `workflows/design-options.js` (line 65).

**Tests to change:** `gate-1-page`, `gate-1-core`, `design-options`, `six-gates` (the SPB-057 test), `setup-approval`.

**Other text that names the folder:** `design-options/SKILL.md` and its `workflow-args.md`, `autonomous/reference/tools.md`, and the plan and summary skills (the summary deletes the ticket's files, so it must clear both folders).

**Prepared 2026-12-22, approved by Josh the same day:** the Gate 1 page `planning/reviews/spb-248-gate-1.html`, with two sample pages
(`spb-248-sample-project-manager.html`, `spb-248-sample-ui-ux-designer.html`). Its questions also cover SPB-249 and SPB-250. Building still waits for SPB-192.
Drafts in `planning/drafts/roles/`: `roles.md` (seven skill descriptions), `core.md` (core rules with the roles in, 4,953 characters; rebuild with
`build-core-draft.mjs`), `branch-notes.md` (build in a separate worktree and push it by hand).

**Gate 1 answers (Josh, 2026-12-22): approved.** Criteria with the Project Manager; design level stays in chat; auto-approve dropped completely (his comment);
demo by QA; approve in the same reply as the answers; this approval covers SPB-248 to SPB-250, then proof before release. The Project Manager sample page still
shows the design-level question and auto-approve; the build follows these answers, not the sample.
The builder today refuses an approval while a question is open: change it to record the answers and the approval together.

## Evidence (2026-12-22, branch `roles`, not merged or released)

- Proof page: `planning/reviews/spb-248-proof.html`. Full run at 6048e3ab: suite 1264 passed, 1 failed, 8 skipped of 1273; starter 19 of 19; tools 66 of 66. The failure
  (a capital letter in `screen-demo.test.mjs`) was fixed after and that file passes. The 7 skipped browser tests passed separately in headless Chrome (`role-pages` 30 of 30). The other skip waits for the personal skill's rename (SPB-251).
- Reviewed by two fresh no-context agents (code; instruction texts): 26 findings. All fixed except: ordinary connection writes in a session Josh drives aren't refused (his call, on the
  proof page), and `screenChanges` or other fields hand-edited after approval aren't detected (left: the same trust as any hand edit before).
- Pages: `role-pages.test.mjs`; samples `planning/reviews/spb-248-final-*.html`. Approval order, reopening and refusals: `roles.test.mjs` and the walk in `planning/reviews/spb-248-evidence/walk.txt`.
- Design level in chat, one-reply approval, skipping the Designer, design-options: skill texts, checked by `project-manager-core` and `design-options` tests. Not tried on a real ticket.
- Hands-off run: its approval hook, `gate.mjs`, commit and merge checks are tested; no full run was made.
- **Decided by Josh, 2026-12-22: don't block ordinary app changes that aren't approved when he drives.** "This will be an unnecessary block." No ticket; don't propose it again. The suite's model scripts, `gate.mjs` and hands-off runs refuse, as before.

- **Released in mendix-agentic 3.0.0 (2026-12-22, fc267ab5), approved by Josh.** Final run on that commit: 1367 tests, 0 failed, 7 browser tests skipped there and passed separately (30 of 30). A third fresh review (5 findings, no way past the approvals): two fixed with tests, one text fixed, one is SPB-274 with a changelog note, one is wording left as is.
