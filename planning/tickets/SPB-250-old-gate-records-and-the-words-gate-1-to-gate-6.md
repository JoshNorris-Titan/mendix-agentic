---
id: SPB-250
title: Old gate records and the words gate 1 to gate 6 keep working
type: task
status: backlog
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

- [ ] An approved old Gate 1 record still counts as approval of both the summary and its design (tested with a design and without).
- [ ] An old record approved with auto-approve counts as approved, and the plan still stops for Josh (tested).
- [ ] An unapproved old record doesn't count, and the session says how to carry on under the new roles (tested).
- [ ] When a ticket has both an old and a new record, the new one wins (tested).
- [ ] A plan file with the old headings can be built, reviewed, proven and summarised.
- [ ] A hands-off run's old gate results are asked for again, never misread as a pass (tested).
- [ ] Saying "gate 1" to "gate 6" starts the matching role; "gate 1" starts the Project Manager.
- [ ] Project rules that say "At Gate 4" and so on are still understood, through one old-to-new line in the core.

## Prep (2026-12-22, read-only)

- **Reading order:** the new record if there is one, else `work/gate-1/<TICKET>.json`. An old approval counts only when its `round` is the file's latest, as today.
- `handTicket` picks the newest record across all folders, so an old ticket's file must not outrank newer work.
- Every saved approval on studio-box-2 is approved, so the "old and unapproved" case needs a test fixture; no project here has one.
- **Plan headings that are read:** `What Josh approved at Gate 1`, `Gate 1 page:` and `Auto-approve:`, by the skills and by the reviewer (told to read only the Gate 1 wording, Requirements, Out of scope, Documents and Demo).
- Renamed skills lose their old slash commands (`/mendix-agentic:gate-2-plan`). Old words work through the new skills' descriptions, so test by saying them in a session, not only by unit test.
