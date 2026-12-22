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
| Gate 2 | Solution Architect | Technical plan, documents touched, risks | Yes, unless auto-approved |
| Gate 3 | Developer | Builds, reports the choices made | Review-level pick only |
| Gate 4 | Code Reviewer | Fresh-context review, a verdict on every finding | No |
| Gate 5 | QA Tester | Tests, screens beside the design, demo recording | No |
| Gate 6 | Release Manager | Summary, deploy checklist, commit message | Yes |

This partly reverses the November choice (planning/inbox.md) to keep all of Gate 1's back-and-forth on one page. The gain:
designs are drawn after the scope is settled.

## Plan

Order: SPB-248 → SPB-249 → SPB-250 → SPB-251 → SPB-252. The first waits for SPB-191, which is changing the suite now. One
release at the end, so no project sees half-renamed gates. About 120 plugin files outside the changelogs mention the gates (24 are tests).

Proposed by Claude and shown to Josh, who didn't object; confirm at the first ticket's Gate 1:
- Acceptance criteria move from the plan to the Project Manager; QA checks against them.
- The design-level question moves from chat onto the Project Manager's page.
- Auto-approve is given to the Project Manager and covers the plan and review level; designs still stop for Josh.
- The demo recording moves from review to QA.
- Helper agents keep their names. Renaming `model-reviewer` would cut it off from its saved memory in each project.

## Acceptance criteria

- [ ] SPB-248 to SPB-252 are done, or cancelled with a reason.
- [ ] A visible change on the throwaway runs through all seven roles, stopping only where the table says.

## Prep (2026-12-22, read-only; at suite 2.42.0)

- **Build on a branch, not `main`.** Projects install from `release`, but any other release cut from `main` (SPB-191, SPB-192)
  would carry a half-finished rename. SPB-248 to SPB-250 go on one branch, merged at SPB-251. Check first how the Stop hook's auto-push treats a branch.
- **SPB-192 (Studio Pro upgrades) also changes the suite and follows SPB-191.** It doesn't block this, but don't run the two side by side. Josh picks which goes first.
- **Saved approvals on studio-box-2:** Titan Time 41, Talon Scheduler 22, Ameristar Orion X 2, WebCoQuote 1. All approved, none open. studio-box-1 not checked.
- Re-check line references at the start: SPB-191 will have moved some.
