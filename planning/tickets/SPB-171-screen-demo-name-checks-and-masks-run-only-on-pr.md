---
id: SPB-171
title: screen-demo — name checks and masks run only on production, and production is recognised reliably
type: story
status: in-progress
priority: P1
epic: SPB-167
estimate: M
assignee: josh
labels: [screen-demo]
depends_on: [SPB-176]
requested_by: 
---


# SPB-171 — screen-demo — name checks and masks run only on production, and production is recognised reliably

## Context

Audit of 2026-12-15 by eight no-context agents after 2.33.0; findings page planning/reviews/screen-demo-audit-2.html. Josh 2026-12-15: name/personal-data checks run only on production (dev and test hold test data), and nothing may make a video longer. Today the ON SCREEN name check runs everywhere and only warns, production is matched by exact name only (app-prod-eu counts as test), masks miss the tab overlay, editable inputs, text areas, placeholders, tooltips, alt text and the page title, and project masks also change proof and Gate 5 evidence. If the cut fails, the uncut video still becomes the MP4.

## Acceptance criteria

- [ ] Production is recognised by the project setting plus name patterns (prod, production, live) in the URL or environment name, shown by unit tests including app-prod-eu
- [ ] On a non-production target no name check runs and no name warning is printed, shown by a test
- [ ] On production a project mustNotAppear list is checked over page text, input values, attributes and the title; any match fails the run and no MP4 is made, shown by a fixture test
- [ ] Masks also cover the tab overlay, input values, placeholders, title, aria-label and alt text, shown by a fixture test (replaces SPB-166 first criterion)
- [ ] Masks apply to the tutorial and demo kinds only, never proof, shown by a test
- [ ] If the sign-in cut fails, no MP4 is made and the run says why, shown by a test

## Notes
