---
id: SPB-177
title: "screen-demo — sharper capture from the browser's own frames"
type: story
status: in-progress
priority: P2
epic: SPB-167
estimate: L
assignee: josh
labels: [screen-demo]
depends_on: [SPB-176]
requested_by: 
---


# SPB-177 — screen-demo — sharper capture from the browser's own frames

## Context

Audit of 2026-12-15 by eight no-context agents after 2.33.0; findings page planning/reviews/screen-demo-audit-2.html. Josh 2026-12-15: name/personal-data checks run only on production (dev and test hold test data), and nothing may make a video longer. A new idea from the audit's outside-practice review, filed as its own story so Josh can pick it. Playwright records at about 1 Mbit/s VP8, which blurs small table text.

## Acceptance criteria

- [ ] Recordings are captured from the browser's own screencast frames and encoded by the suite, with the Playwright recorder as fallback
- [ ] Small table text is legible in a still from the fixture recording at 1920x1080 (contact sheet on the evidence page)
- [ ] Running time is unchanged against the old capture of the same script

## Notes
