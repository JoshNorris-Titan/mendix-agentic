---
id: SPB-248
title: Split Gate 1 into the Project Manager and the UI/UX Designer
type: story
status: backlog
priority: P2
epic: SPB-247
estimate: L
assignee: josh
labels: []
depends_on: [SPB-191]
requested_by: 
---

# SPB-248 — Split Gate 1 into the Project Manager and the UI/UX Designer

## Context

Gate 1 does two jobs on one page. This makes them two skills, `project-manager` and `ui-ux-designer`, each with its own page,
record and approval. See SPB-247 for the roles and what is decided.

## Acceptance criteria

- [ ] The Project Manager's page carries the bug-or-feature label, summary, plain-language acceptance criteria and questions, and no designs.
- [ ] When the work changes a screen, that page also asks the design level, with a recommendation; chat no longer does.
- [ ] The Designer starts only after the Project Manager is approved, has its own page and rounds, and is skipped with one line when no screen changes.
- [ ] The Project Manager's record says whether a screen changes. When it does, or doesn't say, model writes are refused until the design is approved too (tested).
- [ ] Reopening the Project Manager after approval voids the design approval as well (tested).
- [ ] Auto-approve given to the Project Manager lets the plan and review level through; the design still stops.
- [ ] Design levels 3 and 4 (`design-options`) deliver to the Designer's page.
- [ ] A hands-off run still works on its one plan approval, with no design page.

## Notes

- Main pieces: `skills/gate-1-understand`, `skills/design-options` and its workflow, `autonomous/scripts/approvals.mjs`,
  `setup-begin.mjs`, `hooks/require-approval.mjs`, the step list in `lib/settings.mjs`.
- The shared Gate 1 wording between the two markers becomes the Project Manager's; `test/gate-1-core.test.mjs` compares it with the
  personal `gate-1` skill, so that test has to follow the rename (SPB-252).
