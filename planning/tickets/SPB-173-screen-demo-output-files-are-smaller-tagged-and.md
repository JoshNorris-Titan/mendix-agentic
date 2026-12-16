---
id: SPB-173
title: screen-demo — output files are smaller, tagged and complete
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


# SPB-173 — screen-demo — output files are smaller, tagged and complete

## Context

Audit of 2026-12-15 by eight no-context agents after 2.33.0; findings page planning/reviews/screen-demo-audit-2.html. Josh 2026-12-15: name/personal-data checks run only on production (dev and test hold test data), and nothing may make a video longer. Reels and side-by-sides drop the bt709 colour tag (Titan red shifts); the side-by-side halves differ in size and waste half the frame and nothing checks reels; WebMs are 3 to 4 times the MP4 from a keyframe on every faded frame and the MP4 is encoded twice; GIFs have no size cap and loop forever; there is no poster, subtitles and chapters are not inside the MP4, the title card has no chapter, subtitle text is not escaped, keyframes are 10 s apart and reels use a different quality setting.

## Acceptance criteria

- [ ] Reel and side-by-side MP4s carry bt709 tags and the same quality setting as single MP4s, checked with ffprobe
- [ ] The side-by-side scales both halves to the same size and fills the frame, and reels are checked like single videos
- [ ] The WebM is no more than 1.5 times the MP4 size on the fixture recording, and the MP4 is encoded once
- [ ] GIF export has a size cap and plays once by default
- [ ] Each MP4 gets a poster image, embedded subtitles and chapters, a title-card chapter, keyframes at most 2 s apart, and escaped subtitle text, all checked in tests
- [ ] None of these changes the running time of a video, checked by comparing durations in a test

## Notes
