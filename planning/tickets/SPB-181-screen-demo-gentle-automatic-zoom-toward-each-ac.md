---
id: SPB-181
title: screen-demo — gentle automatic zoom toward each action
type: story
status: cancelled
priority: P3
epic: SPB-189
estimate: M
assignee: josh
labels: [screen-demo]
depends_on: []
requested_by: 
---


# SPB-181 — screen-demo — gentle automatic zoom toward each action

## Context

Audit of 2026-12-15 by eight no-context agents after 2.33.0; findings page planning/reviews/screen-demo-audit-2.html. Josh 2026-12-15: name/personal-data checks run only on production (dev and test hold test data), and nothing may make a video longer. A new idea from the audit's outside-practice review, filed as its own story so Josh can pick it. Also answers the small-text finding.

## Acceptance criteria

- [ ] An optional zoom moves the view toward the widget acted on and back, without adding running time
- [ ] The pointer and highlight stay on the subject while zoomed, shown by a fixture recording

## Notes

Cancelled 2026-12-16: Josh dropped all the remaining screen-demo tickets ("Drop all of those screen demo tickets").
