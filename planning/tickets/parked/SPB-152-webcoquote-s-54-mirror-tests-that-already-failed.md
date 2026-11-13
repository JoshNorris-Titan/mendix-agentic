---
id: SPB-152
title: "WebCoQuote's 54 mirror tests that already failed before the suite move"
type: task
status: cancelled
priority: P3
epic: SPB-097
estimate: M
assignee: josh
labels: [webcoquote]
depends_on: []
requested_by: 
---

# SPB-152 — WebCoQuote's 54 mirror tests that already failed before the suite move

## Context

Found in SPB-138 (2026-11-04); Josh chose at its Gate 1 that remaining mirror test failures become a WebCoQuote-labelled ticket here. On the proof copy after the move, 54 of 2,588 mirror tests in `WebCoQuote\ui` fail: exactly the 54 that failed after SPB-126's engine moves, 0 new (SPB-126: 55 before any engine work, 54 after). By file: P0/reference 8, P2/seed-check 2, P3/documents 4, P3/pull-offline 2, P6/pages 1, S3/navigation 9, S4/oracle 8, S5/matrix 2, S5/pages 7, S6/design-properties 3, S7/stale 6, S9/render 2. Many pin the model or baselines as they were when the mirror was scaffolded (census, committed baselines, fixtures). Names: `planning/reviews/spb-126-evidence/checks-webcoquote.txt`; run: `planning/reviews/spb-138-evidence/proof-vitest.json`. They are WebCoQuote's own work, not the suite's: fix each, re-pin it to the current model, or retire it.

## Acceptance criteria

- [ ] 

## Notes

SPB-164 (2026-11-05): on the spb-126-proof copy under suite 1.17.0, 27 of WebCoQuote's own quick tests fail (S3/navigation 9, S4/oracle 8, S5/pages 7, S5/matrix 2, P6/pages 1), identically on the 1.16.0 engine files (`reviews/spb-164-evidence/wcq-project-failures-on-1.16.0.txt`); many of the 54 were in tests now moved to the suite and pass there. Recount on the real mirror when it takes 1.17.0 (SPB-177).

SPB-177 (2026-11-05): on the real WebCoQuote mirror under 1.17.0 the same 27 own quick tests fail as on the proof copy, plus 8 in the suite's `test/suite/P0/reference.test.ts` about the committed reference set (6 pages whose PNG + manifest no longer hold, a folder for no mirrored page, and more than one stylesheet build in the set). The project's old copy of that test fails the same 8 at the mirror's HEAD, so they predate the upgrade; the proof copy passed only because its reference set was rewritten (`reviews/spb-164-evidence/spb-164-evidence-wcq-update-reference.txt`). Fix: reshoot the reference set after Josh approves the pictures that moved.
The background check's reference sweep stops on the same cause: `diff --reference: SalesQuotation.AllQuotes has no reference` (`reviews/spb-177-evidence/wq-gate.txt`).

2026-11-05: when this is fixed, consider re-adding WebCoQuote's preCommit mirror check (removed from its settings while these failures stand - SPB-153's Notes).

Cancelled 2026-11-13: the mirror is retired (SPB-265, Josh approved Gate 1 that day).
