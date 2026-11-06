---
id: SPB-107
title: Revisit the workflow additions parked for later
type: spike
status: done
priority: P3
epic: SPB-097
estimate: 
assignee: josh
labels: []
depends_on: [SPB-102]
requested_by: 
---

# SPB-107 — Revisit the workflow additions parked for later

## Context

Josh marked these additions "later" on the sort page (SPB-098): p4 end-to-end tests in their own repo
run against dev; p5 the unattended end-to-end fix loop; p6 the cap on end-to-end growth; m7 eight-angle
design research; s2 copied page regions stay identical; t6 a whole backlog from a client's requirements
(Brookfield); t7 end-to-end changes approved before the PR opens; w5 unused-widget and role-surface reports.
They stay in Titan Time (Brookfield for t6) meanwhile.

**Trigger:** every project is on the suite (SPB-102 done), or a second project wants one of them,
whichever comes first.

## Acceptance criteria

- [x] Each of the eight is decided again as port, leave or drop, and Josh has approved the decisions
- [x] Each one to port has its own ticket

## Notes

**Decision (2026-11-05, recommended answers, pre-approved by Josh for this pass).** Trigger met: SPB-102 is done, every project is on the suite. No second project has asked for any of the eight. Each item had three options: port into the suite, leave it in the project that has it (with a named trigger to revisit), or drop it.

| # | Addition | Decision | Why |
|---|---|---|---|
| p4 | End-to-end tests in their own repo, run against dev | **Leave** in Titan Time | Only Titan Time has an end-to-end repo and a dev it tests; no other project has specs. Trigger: a second project starts an end-to-end test repo. |
| p5 | Unattended end-to-end fix loop | **Leave** in Titan Time (`e2e-autofix`) | Built on p4's repo and CI; nothing to run it on elsewhere. Same trigger as p4. |
| p6 | Cap on end-to-end growth | **Port: already done** | SPB-129 shipped it as the `tests.newEndToEnd: false` setting (pre-commit check, hands-off commit refusal, session start line). No new ticket. |
| m7 | Eight-angle design research | **Drop** from the suite list | The suite's `design-options` (SPB-104) covers the need on every project at a lower cost; Titan Time keeps its own `ui-research` skill as a project tool. |
| s2 | Copied page regions stay identical | **Leave** in Titan Time (`tools/mirrored-regions.json`, `check_mirrors.py`) | The regions list is Titan Time's page structure; no other project copies regions between pages. Trigger: a second project asks for it. |
| t6 | Whole backlog from a client's requirements | **Leave** in Brookfield | A once-per-client kickoff step, used once so far. Trigger: the next new client app kicks off; then decide whether it joins the starter. |
| t7 | End-to-end changes approved before the PR opens | **Leave** in Titan Time | Only applies where a ticket changes a separate test repo (p4). Same trigger as p4. |
| w5 | Unused-widget and role-surface reports | **Port**: SPB-184 | Read-only, generic to any Mendix app (widget packages that add-on upgrades bring back; what a role can reach after a security change). WebCoQuote's security review (SPB-180) is the next use. |

Tickets: p6's is SPB-129 (done); w5's is SPB-184.

Approval (2026-11-05): Josh, in the orchestrating session, pre-approved the recommended answer on every open decision in this backlog pass and asked that tickets close without a final approval stop.
