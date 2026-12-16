---
id: SPB-184
title: screen-demo — one script, several languages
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


# SPB-184 — screen-demo — one script, several languages

## Context

Audit of 2026-12-15 by eight no-context agents after 2.33.0; findings page planning/reviews/screen-demo-audit-2.html. Josh 2026-12-15: name/personal-data checks run only on production (dev and test hold test data), and nothing may make a video longer. A new idea from the audit's outside-practice review, filed as its own story so Josh can pick it.

## Acceptance criteria

- [ ] Captions, steps, title and end card can come from a per-language file and the run writes one video per language
- [ ] A missing translation fails the run before recording

## Notes

Cancelled 2026-12-16: Josh dropped all the remaining screen-demo tickets ("Drop all of those screen demo tickets").
