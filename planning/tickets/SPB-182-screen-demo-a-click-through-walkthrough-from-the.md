---
id: SPB-182
title: screen-demo — a click-through walkthrough from the same run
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


# SPB-182 — screen-demo — a click-through walkthrough from the same run

## Context

Audit of 2026-12-15 by eight no-context agents after 2.33.0; findings page planning/reviews/screen-demo-audit-2.html. Josh 2026-12-15: name/personal-data checks run only on production (dev and test hold test data), and nothing may make a video longer. A new idea from the audit's outside-practice review, filed as its own story so Josh can pick it. Like Arcade: one screen per step with a hotspot to click.

## Acceptance criteria

- [ ] A run can write a click-through HTML page with one still per step and a hotspot on the widget acted on
- [ ] Clicking the hotspot moves to the next step; the caption shows with each

## Notes

Cancelled 2026-12-16: Josh dropped all the remaining screen-demo tickets ("Drop all of those screen demo tickets").
