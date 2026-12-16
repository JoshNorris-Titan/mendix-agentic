---
id: SPB-176
title: screen-demo — a test app that behaves like Mendix
type: chore
status: in-progress
priority: P2
epic: SPB-167
estimate: M
assignee: josh
labels: [screen-demo]
depends_on: []
requested_by: 
---


# SPB-176 — screen-demo — a test app that behaves like Mendix

## Context

Audit of 2026-12-15 by eight no-context agents after 2.33.0; findings page planning/reviews/screen-demo-audit-2.html. Josh 2026-12-15: name/personal-data checks run only on production (dev and test hold test data), and nothing may make a video longer. The test fixture changes pages with a reload, has no Data grid 2, no combo box that loads or stays open, no names in editable inputs and a sign-in that accepts anything, so the live tests miss what breaks on real Mendix. Reels, before/after, MP4 and GIF export never actually run in tests, and the cut is tested by reading source text.

## Acceptance criteria

- [ ] The fixture changes pages without a reload and has a Data grid 2, a loading combo box, editable inputs holding names, a strict sign-in and save and delete requests the guard can see
- [ ] Reel, before/after, MP4 and GIF export run end to end in tests and their outputs are checked with ffprobe
- [ ] The sign-in cut is tested on a real recording (the first frame after the cut is not the sign-in page)
- [ ] The full screen-demo suite passes twice in a row

## Notes
