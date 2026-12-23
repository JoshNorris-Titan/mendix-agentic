---
id: SPB-250
title: Old gate records and the words gate 1 to gate 6 keep working
type: task
status: done
priority: P2
epic: SPB-247
estimate: M
assignee: josh
labels: []
depends_on: [SPB-248, SPB-249]
requested_by: 
---

# SPB-250 — Old gate records and the words gate 1 to gate 6 keep working

## Context

Titan Time, Talon Scheduler, Ameristar Orion X and WebCoQuote have saved approvals under `work/gate-1/` and plan files with
the old headings. Without this, updating mid-ticket would lose an approval and block the build. See SPB-247.

## Acceptance criteria

- [x] An approved old Gate 1 record still counts as approval of both the summary and its design (tested with a design and without).
- [x] An old record approved with auto-approve counts as approved, and the plan still stops for Josh (tested).
- [x] An unapproved old record doesn't count, and the session says how to carry on under the new roles (tested).
- [x] When a ticket has both an old and a new record, the new one wins (tested).
- [x] A plan file with the old headings can be built, reviewed, proven and summarised.
- [x] A hands-off run's old gate results are asked for again, never misread as a pass (tested).
- [x] Saying "gate 1" to "gate 6" starts the matching role; "gate 1" starts the Project Manager.
- [x] Project rules that say "At Gate 4" and so on are still understood, through one old-to-new line in the core.

## Prep (2026-12-22, read-only)

- **Reading order:** the new record if there is one, else `work/gate-1/<TICKET>.json`. An old approval counts only when its `round` is the file's latest, as today.
- `handTicket` picks the newest record across all folders, so an old ticket's file must not outrank newer work.
- Every saved approval on studio-box-2 is approved, so the "old and unapproved" case needs a test fixture; no project here has one.
- **Plan headings that are read:** `What Josh approved at Gate 1`, `Gate 1 page:` and `Auto-approve:`, by the skills and by the reviewer (told to read only the Gate 1 wording, Requirements, Out of scope, Documents and Demo).
- Renamed skills lose their old slash commands (`/mendix-agentic:gate-2-plan`). Old words work through the new skills' descriptions, so test by saying them in a session, not only by unit test.

## Evidence (2026-12-22, branch `roles`, not merged or released)

- Proof page: `planning/reviews/spb-248-proof.html`. Full run at 6048e3ab: suite 1264 passed, 1 failed, 8 skipped of 1273; starter 19 of 19; tools 66 of 66. The failure
  (a capital letter in `screen-demo.test.mjs`) was fixed after and that file passes. The 7 skipped browser tests passed separately in headless Chrome (`role-pages` 30 of 30). The other skip waits for the personal skill's rename (SPB-251).
- Reviewed by two fresh no-context agents (code; instruction texts): 26 findings. All fixed except: ordinary connection writes in a session Josh drives aren't refused (his call, on the
  proof page), and `screenChanges` or other fields hand-edited after approval aren't detected (left: the same trust as any hand edit before).
- Old records, precedence and old results: `roles.test.mjs`. Old words: `planning/reviews/spb-248-evidence/words.txt`, 9 of 9 fresh sessions started the right role.
- Old plan headings: by reading (developer, reviewer, QA and architect texts name them; the text reviewer confirmed). No old plan was run through.

- **Released in mendix-agentic 3.0.0 (2026-12-22, fc267ab5), approved by Josh.** Final run on that commit: 1367 tests, 0 failed, 7 browser tests skipped there and passed separately (30 of 30). A third fresh review (5 findings, no way past the approvals): two fixed with tests, one text fixed, one is SPB-274 with a changelog note, one is wording left as is.
