---
id: SPB-174
title: screen-demo — the checker catches teaching gaps without adding time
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


# SPB-174 — screen-demo — the checker catches teaching gaps without adding time

## Context

Audit of 2026-12-15 by eight no-context agents after 2.33.0; findings page planning/reviews/screen-demo-audit-2.html. Josh 2026-12-15: name/personal-data checks run only on production (dev and test hold test data), and nothing may make a video longer. In the re-made invoice video a 13 s stretch had actions but no caption, one caption stayed up across three screens and past the change to August, the subtitle file showed the first step over the title card and left out the end card, the end card ghosts over the table, the library's reading-time holds trip its own 8 s nothing-moves check, and a highlight label is shown on screen but not written to the subtitle file. Fixes must cut or shorten, never add time.

## Acceptance criteria

- [ ] The checker fails a stretch of more than 6 s with actions but no caption, shown by a test
- [ ] A caption ends when the screen changes to a new page, shown by a test
- [ ] The subtitle file shows the title over the title card and includes the end card, and the end card no longer ghosts over the page
- [ ] A highlight label is written to the subtitle file (replaces SPB-166 second criterion)
- [ ] A caption hold the library sets never trips the nothing-moves check; long captions are flagged as too long to read rather than held longer
- [ ] No new check adds running time to a passing video

## Notes
