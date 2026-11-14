---
id: SPB-265
title: "Retire the mirror: Gate 1 shows a true-to-life design and the questions on one page, Gate 2 plans"
type: epic
status: in-progress
priority: P1
epic: 
estimate: XL
assignee: josh
labels: [mirror, workflow]
depends_on: []
requested_by: 
---

# SPB-265 — Retire the mirror: Gate 1 shows a true-to-life design and the questions on one page, Gate 2 plans

## Context

Josh decided on 2026-11-13 to retire the mirror completely (item 1 of planning/inbox.md, written that day). He used it to see exactly how a change would look and work before it was built; that job moves into Gate 1. Gate 1 becomes one local page holding the plain-language summary, a design of the screen that is close to one-to-one with the real app (only when the work changes what a user sees; a background-only change gets none), and the open questions, each with a comment box and one Copy answers button. Before Gate 1 on a visible change, Claude finds or asks for a design-research level: 1 = design what Josh describes; 2 = a few designs; 3 = 2-4 agents, 6-8 designs; 4 = 5-7 agents, 10-15 designs. After Josh answers, Claude regenerates the page with only the design he described and only the questions still open (new sub-questions added), so all Gate 1 back-and-forth stays on the page. Gate 2 is the detailed plan. "Auto-approve" given with the Gate 1 approval approves the Gate 2 plan and takes Claude's recommended review level.

Supersedes SPB-264 (the keep/cut/retire spike) and the open mirror tickets. Gate 1 questions page: planning/reviews/spb-265-gate-1.html.

## Acceptance criteria

- [x] Josh has approved the Gate 1 page and his answers are in Notes. (Round 2 approved 2026-11-13; answers in Notes.)
- [x] Child tickets filed for the split he picks (SPB-266, 267, 268, 269) (new Gate 1, new Gate 2 + auto-approve, mirror out of suite and starter, projects take the release and lose their mirrors).

## Notes

Gate 1 round 1 answers (2026-11-13), from planning/reviews/spb-265-gate-1.html:
1. Gates: six, numbered the same in every project (1 understand + design + questions, 2 plan, 3 build, 4 review, 5 prove, 6 summary); per-project renames go.
2. Design fidelity: built from the app's compiled styles and the exact markup Mendix produces per widget, realistic data, working clicks; at prove, the real app's screenshot beside the approved design, differences named.
3. Design scope: just the part that changes.
4. Design level: if the request names none, one line in chat asking, with a recommendation, before starting.
5. Level 2: three or four designs.
6. Gate 1 output: always the page, every project.
7. Auto-approve: plan and review level go through unless the plan finds something Gate 1 never mentioned (who can see or change what, data deleted, a design that can't be built as approved); then it stops.
8. Style spill: list the screens a style change can reach; before/after pictures at prove where running the app is allowed.
9. Screen demos: project-level setting, either recorded in the local app after the work or in a deployed environment (development / sandbox / testing) once deployed. Titan Time and WebCoQuote: turn on running the app, record in the local app.
10. Mirror folders: archive the three GitHub repos read-only; local folders to a 30-day holding folder, then delete.
11. Cancel all 18 open mirror tickets incl. SPB-264, citing SPB-265.
12. Split: epic, four pieces, one major suite release.
