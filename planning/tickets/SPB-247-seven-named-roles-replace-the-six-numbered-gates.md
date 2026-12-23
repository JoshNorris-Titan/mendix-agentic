---
id: SPB-247
title: Seven named roles replace the six numbered gates
type: epic
status: backlog
priority: P2
epic: 
estimate: 
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-247 — Seven named roles replace the six numbered gates

## Context

Josh asked (2026-12-22) for the gates to be named after the job each one does, and for gates holding two jobs to be
separated. **Planned only: don't start until he says so.** Decided by Josh the same day: the Project Manager and the
UI/UX Designer stop separately; the names below; his non-Mendix repos use the role names too.

| Today | Role | Job | Stops for Josh |
|---|---|---|---|
| Gate 1, first half | Project Manager | Plain-language summary, open questions, acceptance criteria | Yes |
| Gate 1, second half | UI/UX Designer | True-to-life designs, reworked from his notes; skipped when no screen changes | Yes |
| Gate 2 | Solution Architect | Technical plan, documents touched, risks | Yes |
| Gate 3 | Developer | Builds, reports the choices made | Review-level pick only |
| Gate 4 | Code Reviewer | Fresh-context review, a verdict on every finding | No |
| Gate 5 | QA Tester | Tests, screens beside the design, demo recording | No |
| Gate 6 | Release Manager | Summary, deploy checklist, commit message | Yes |

This partly reverses the November choice (planning/inbox.md) to keep all of Gate 1's back-and-forth on one page. The gain:
designs are drawn after the scope is settled.

## Plan

Order: SPB-248 → SPB-249 → SPB-250 → SPB-251 → SPB-252. The first waits for SPB-191 and SPB-192, which change the suite too. One
release at the end, so no project sees half-renamed gates. About 120 plugin files outside the changelogs mention the gates (24 are tests).

Decided by Josh at Gate 1 (2026-12-22, `planning/reviews/spb-248-gate-1.html`), except the last, which is Claude's:
- Acceptance criteria move from the plan to the Project Manager; QA checks against them.
- The design-level question stays in chat, asked before the Project Manager's page as today.
- **Auto-approve is dropped completely.** The plan and the review-level pick always stop for Josh. Hands-off runs keep their one approval, and a project's `workflow.skip: ["plan"]` stays.
- Josh can approve in the same reply as his answers. The page comes back only if an answer changes the work or he asks for a redraw.
- One approval covers SPB-248 to SPB-250. Then proof goes to Josh before anything is released.
- The demo recording moves from review to QA.
- Helper agents keep their names. Renaming `model-reviewer` would cut it off from its saved memory in each project.

## Acceptance criteria

- [ ] SPB-248 to SPB-252 are done, or cancelled with a reason.
- [x] A visible change on the throwaway runs through all seven roles, stopping only where the table says.

## Prep (2026-12-22, read-only; at suite 2.42.0)

- **Build on a branch, not `main`.** Projects install from `release`, but any other release cut from `main` (SPB-191, SPB-192)
  would carry a half-finished rename. SPB-248 to SPB-250 go on one branch, merged at SPB-251. Check first how the Stop hook's auto-push treats a branch.
- **SPB-192 (Studio Pro upgrades) goes first** (Josh, 2026-12-22): this starts once SPB-191 and SPB-192 are both closed. It changes the suite too.
- **Saved approvals on studio-box-2:** Titan Time 41, Talon Scheduler 22, Ameristar Orion X 2, WebCoQuote 1. All approved, none open. studio-box-1 not checked.
- Re-check line references at the start: SPB-191 will have moved some.
- Visible change through all seven roles: SPB-251's ROLE-1 (2026-12-22).
