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

- [x] Stretches where nothing moves and no caption is changing, longer than 1.5 s, are sped up in the MP4 with the subtitles and chapters re-timed to match
- [ ] The re-recorded invoice video is shorter than its 2.33.0 take with this on
- [x] A setting turns it off

## Notes

Evidence (2026-12-15, test/screen-demo-media.test.mjs):
- finishMp4 finds still stretches (freezedetect), plays their middle 4x, keeps 0.4 s at each end and each caption/chapter's reading time; embedded subtitles and chapters re-timed (test).
- speedUp:false turns it off (test); export.mjs only with --speed-up; startDemo({speedUp}) wired in demo-lib.
- Stand-in for criterion 2: the 2.33.0 invoice take run through finishMp4 went 58.0 s to 54.85 s; fixture 39.88 s to 35.84 s. Criterion 2 waits for the re-record after release.
- Note: the .vtt beside the WebM is not re-timed (the WebM isn't sped up).
