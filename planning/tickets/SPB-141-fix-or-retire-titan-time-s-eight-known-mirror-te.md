---
id: SPB-141
title: "Fix or retire Titan Time's eight known mirror test failures"
type: task
status: done
priority: P2
epic: SPB-097
estimate: S
assignee: josh
labels: [titan-time]
depends_on: [SPB-137]
requested_by: 
---

# SPB-141 — Fix or retire Titan Time's eight known mirror test failures

## Context

Left over from moving Titan Time's mirror onto the suite engine (SPB-126, SPB-137). Four test/P1 before-proofs (TT-742, TT-814, TT-815, TT-817) assert the older model; four test/P3/widgets ProgressBar goldens expect a widget the checkout's build doesn't have. They are Titan Time's own tests, not the suite's.

## Acceptance criteria

- [x] Each of the eight failures is either fixed in Titan Time's mirror or retired with the reason written in the mirror's `DIVERGENCES.md`
- [x] `npx vitest run` in Titan Time's mirror has no failures

## Notes

SPB-164 (2026-11-05): on the spb-126-proof copy under suite 1.17.0, 40 of Titan Time's own quick tests fail (S8/listview 15, S8/gallery 11, S4/oracle 6, S4/action-roles 4, S3/topbar 2, S4/gates 1, S3/layout-widgets 1), identically on the 1.16.0 engine files (`reviews/spb-164-evidence/tt-project-failures-on-1.16.0.txt`). Several of the moved P1 tests are now the suite's (`test/suite/P1/`). Check the count on the real mirror when it takes 1.17.0 (SPB-177).

SPB-177 (2026-11-05): on the real Titan Time mirror under 1.17.0 the same 40 own quick tests fail as on the proof copy (`reviews/spb-177-evidence/tt-check.txt`). The real mirror's other red lines (flows behind the model, mixed reference set, `Core.Account_New` reconcile error) are SPB-178, not this ticket.

Closed 2026-11-06: Titan Time ui 9cba3c1..08775d0 + review follow-up c404a09, pushed. Proposals the model caught up with retired (DIVERGENCES section M); counts re-pinned to the current model; stand-ins kept with reasons (M3, M4, M14). Review: retirements justified; the journey's Previous-then-Next step restored as an expected failure pinned to SPB-210. A full run's only failures are load timeouts (SPB-188); on 1.20.0 Titan Time's check is 2194 passed, 0 fail (planning/reviews/rollout-1.20.0/titan-time.txt).
