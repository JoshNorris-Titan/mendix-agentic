---
id: SPB-205
title: "WebCoQuote: strip five unstyled classes from Homepage and Administration_Home"
type: task
status: backlog
priority: P3
epic: SPB-097
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-205 — WebCoQuote: strip five unstyled classes from Homepage and Administration_Home

## Context

From SPB-173 (2026-11-05): no theme rule has ever targeted card-active, dashboard-container, dashboard-wrapper, homepage-icon-container (Homepage) or inner-card (Administration_Home); strip them at each page's next gated edit (widgets listed in ui/test/orphan-classes.allow.json and planning/reviews/spb-173-evidence/decisions.txt), update ui/src/pages/Homepage.tsx, and remove the five allow-list entries. Model change on a local ticket branch only; WebCoQuote tooling never committed.

## Acceptance criteria

- [ ] 

## Notes

SPB-173 review (2026-11-05): logo-container (SalesQuotation.Login, logoContainer) is also a strip - a custom name no Atlas template or Marketplace page uses. Six classes in all; Login is the third page.
