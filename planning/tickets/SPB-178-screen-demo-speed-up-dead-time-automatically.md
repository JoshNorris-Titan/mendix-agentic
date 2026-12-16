---
id: SPB-178
title: screen-demo — speed up dead time automatically
type: story
status: in-progress
priority: P2
epic: SPB-167
estimate: M
assignee: josh
labels: [screen-demo]
depends_on: [SPB-176]
requested_by: 
---


# SPB-178 — screen-demo — speed up dead time automatically

## Context

Audit of 2026-12-15 by eight no-context agents after 2.33.0; findings page planning/reviews/screen-demo-audit-2.html. Josh 2026-12-15: name/personal-data checks run only on production (dev and test hold test data), and nothing may make a video longer. A new idea from the audit's outside-practice review, filed as its own story so Josh can pick it. Waits for the app (loading, saving) show a still screen that only costs the viewer time.

## Acceptance criteria

- [ ] Stretches where nothing moves and no caption is changing, longer than 1.5 s, are sped up in the MP4 with the subtitles and chapters re-timed to match
- [ ] The re-recorded invoice video is shorter than its 2.33.0 take with this on
- [ ] A setting turns it off

## Notes
