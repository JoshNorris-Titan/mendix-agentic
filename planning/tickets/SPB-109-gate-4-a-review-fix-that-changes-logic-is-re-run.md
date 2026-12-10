---
id: SPB-109
title: Gate 4 — a review fix that changes logic is re-run in the app before it counts as fixed
type: story
status: in-progress
priority: P2
epic: 
estimate: S
assignee: josh
labels: [gate-4, review]
depends_on: []
requested_by: WebCoQuote
---

# SPB-109 — Gate 4 — a review fix that changes logic is re-run in the app before it counts as fixed

## Context

At Gate 4 a fix counts as done once its documents pass the error check. In WebCoQuote
(rfq-waiting-status, 2026-12-02) a review fix passed the error check but broke the RFQ send; only
the screen demo caught it. A clean error check says the model compiles, not that the path still
works. WebCoQuote carries this as its own Gate 4 rule; it holds for every project that may run the
app.

## Acceptance criteria

- [ ] `gate-4-review` says a fix that changes logic (a microflow, nanoflow, expression, rule or data source; not wording or styling) is not fixed until the app has been saved, restarted and the path it touches clicked through
- [ ] The verdict for such a finding names the path run and what was seen
- [ ] Where Claude can't run the app (`allowRunApp` off), the finding is reported as fixed but not re-run, and the clicks go to Josh's list at Gate 5
- [ ] The rule comes out of WebCoQuote's `CLAUDE.md` once released

## Notes

Raised while bringing WebCoQuote in line with the suite, 2026-12-10.
