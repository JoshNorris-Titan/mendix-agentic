---
id: SPB-170
title: screen-demo — trim never destroys a video
type: bug
status: in-progress
priority: P1
epic: SPB-167
estimate: S
assignee: josh
labels: [screen-demo]
depends_on: [SPB-176]
requested_by: 
---


# SPB-170 — screen-demo — trim never destroys a video

## Context

Audit of 2026-12-15 by eight no-context agents after 2.33.0; findings page planning/reviews/screen-demo-audit-2.html. Josh 2026-12-15: name/personal-data checks run only on production (dev and test hold test data), and nothing may make a video longer. trim.mjs with a start past the end writes an empty file over the original and exits 0; trimming an MP4 writes WebM data under the .mp4 name.

## Acceptance criteria

- [ ] A start or end past the video's length is refused with a non-zero exit and the original is untouched, shown by a test
- [ ] Trimming an .mp4 gives a real MP4 and a .webm a real WebM, checked with ffprobe in a test
- [ ] The trimmed file is written beside the original and only replaces it after it is checked

## Notes
