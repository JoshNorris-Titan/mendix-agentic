---
id: SPB-110
title: Gate 4 demo — a flow that ends by opening a page is started from every screen that reaches it
type: story
status: in-progress
priority: P2
epic: 
estimate: S
assignee: josh
labels: [gate-4, screen-demo]
depends_on: []
requested_by: WebCoQuote
---

# SPB-110 — Gate 4 demo — a flow that ends by opening a page is started from every screen that reaches it

## Context

The demo at Gate 4's close records one route through the change. In WebCoQuote (rfq-close-stay,
2026-12-03) the close rework was demoed only from the worklist; closing from a quote dropped the
person on the worklist, and nobody saw it until later. A flow that ends by opening a page (or
closing back to one) behaves differently depending on where it was started, so one route proves
little.

## Acceptance criteria

- [ ] `gate-2-plan`'s **Demo** line, for a flow that opens or returns to a page at its end, lists every screen that can start it (found from the model: callers, buttons, menu items)
- [ ] `screen-demo` records the flow once from each listed screen, and the captions name the start screen
- [ ] The Gate 4 reviewer checks that the list of start screens is complete
- [ ] The rule comes out of WebCoQuote's `CLAUDE.md` once released

## Notes

Raised while bringing WebCoQuote in line with the suite, 2026-12-10.
