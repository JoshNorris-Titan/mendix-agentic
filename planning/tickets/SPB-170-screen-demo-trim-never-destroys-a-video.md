---
id: SPB-170
title: screen-demo — trim never destroys a video
type: bug
status: done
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

- [x] A start or end past the video's length is refused with a non-zero exit and the original is untouched, shown by a test
- [x] Trimming an .mp4 gives a real MP4 and a .webm a real WebM, checked with ffprobe in a test
- [x] The trimmed file is written beside the original and only replaces it after it is checked

## Notes

Evidence (2026-12-15, test/screen-demo-media.test.mjs 13/13 pass):
- Past-the-end start/end and end-before-start refused with PAST-THE-END / BAD-RANGE, non-zero exit from trim.mjs; test checks the original's bytes are identical (function and CLI).
- .mp4 trims to H.264 MP4 and .webm to WebM, checked with fileInfo (ffmpeg -i parse).
- Cut written to <name>.cut.<ext>, checked (container, codec, length within 0.5 s) before replacing; else CUT REFUSED, nothing left behind.
- Can fail: HEAD trim.mjs makes all 3 trim tests fail (Missing expected exception; Matroska under .mp4).

Close-out (2026-12-16, approved by Josh on planning/reviews/spb-167-evidence.html; shipped in 2.34.0 and 2.34.1). Discovered: work found on the way is filed as SPB-186 (masked field saved with its mask), SPB-187 (spike: read which microflows save from the model) and SPB-188 (before-recording gate, measured time table). Invalidated: none; SPB-166 was already cancelled at Gate 1 and folded into SPB-171/174/175. Deferrable: the ready queue (SPB-111, SPB-143, SPB-154) is unrelated and stays. Assumptions: no decision records exist (planning/decisions/ is absent).
