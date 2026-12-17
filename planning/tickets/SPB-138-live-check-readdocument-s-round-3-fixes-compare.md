---
id: SPB-138
title: "Live-check readDocument's round-3 fixes, --compare NOT READABLE and ds-smoke's domain-model rule on 11.12.6"
type: task
status: cancelled
priority: P3
epic: 
estimate: S
assignee: josh
labels: [suite, authoring]
depends_on: []
requested_by: 
---

# SPB-138 — Live-check readDocument's round-3 fixes, --compare NOT READABLE and ds-smoke's domain-model rule on 11.12.6

## Context

From SPB-056 round 3 (2026-12-11): the round-3 fixes were proven on fakes only, no Studio Pro: lib/mcp.mjs readDocument matches path-read answers by path and has a 120 s time budget (2000 calls backstop); mf-build --compare stops with exit 2 NOT READABLE when its by-path re-reads fail; ds-smoke treats only the read's own "Could not find '<module>'" as no domain model and stops with exit 2 on a flow it can't read. The prove script's round-3 clean-up change (removing only the stand-in folders it saw appear) is unrun live too.

## Acceptance criteria

- [ ] On the 11.12.6 throwaway, a path-by-path `readDocument` of a deep document returns the same shape as the fakes predict, with no path answered by another's value; call count and time recorded
- [ ] `mf-build --compare` exits 2 NOT READABLE when its by-path re-read is made to fail live (e.g. a document deleted between read and re-read), and 0 on a matching flow
- [ ] ds-smoke on a module with no domain model reports UNKNOWN and on an unreadable flow exits 2, live (or NOT SUPPORTED if SPB-136 is still open, recorded)
- [ ] `prove-mf-build-steps.mjs` round-3 clean-up runs live with a forced failure and leaves no stand-in folder; evidence saved

## Notes

Cancelled 2026-12-17: Josh dropped the tickets that only test something already built. The live check described here was not done.
