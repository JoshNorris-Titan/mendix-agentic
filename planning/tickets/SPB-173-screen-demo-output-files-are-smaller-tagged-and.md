---
id: SPB-173
title: screen-demo — output files are smaller, tagged and complete
type: story
status: done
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

- [x] Reel and side-by-side MP4s carry bt709 tags and the same quality setting as single MP4s, checked with ffprobe
- [x] The side-by-side scales both halves to the same size and fills the frame, and reels are checked like single videos
- [x] The WebM is no more than 1.5 times the MP4 size on the fixture recording, and the MP4 is encoded once
- [x] GIF export has a size cap and plays once by default
- [x] Each MP4 gets a poster image, embedded subtitles and chapters, a title-card chapter, keyframes at most 2 s apart, and escaped subtitle text, all checked in tests
- [x] None of these changes the running time of a video, checked by comparing durations in a test

## Notes

Evidence (2026-12-15, test/screen-demo-media.test.mjs 13/13 pass; each check shown to fail with its fix reverted):
- One MP4 setting (mp4Codec in lib/media.mjs: crf 18, slow, bt709 convert+tags); test reads x264 settings from single, reel and side-by-side and finds them equal.
- Side-by-side halves both 960x540 (1920x630, no letterbox), edge-pixel test; reels and before/after get a contact sheet in .checks, analyseFrames/checkLines and a tag/length check; a 9 s still in a reel is reported. buildReel/buildBeforeAfter return {out, lines}.
- WebM: VP9 crf 24 when available, 2 s keyframes (VP8 -g 50 otherwise). Fixture output 18.3 MB to 2.88 MB vs 3.30 MB MP4 (0.87x); invoice take 23.8 MB to 8.7 MB vs 9.7 MB (0.90x); synthetic fade test enforces 1.5x. Encoded once via finishMp4 on the uncut recording (wired into demo-lib in SPB-172 work).
- GIF: 8 MB cap stepping fps/width down, GIF-TOO-BIG if it can't fit; plays once unless --loop.
- finishMp4: poster <stem>.poster.jpg, embedded subtitles and chapters, title-card chapter, keyframes every 2 s and at chapter starts, escaped subtitle text (A & B <now> survives).
- Durations: test compares MP4 (speed-up off), GIF, reel, side-by-side and trim against sources; finishMp4 refuses an output longer than its source.

Close-out (2026-12-16, approved by Josh on planning/reviews/spb-167-evidence.html; shipped in 2.34.0 and 2.34.1). Discovered: work found on the way is filed as SPB-186 (masked field saved with its mask), SPB-187 (spike: read which microflows save from the model) and SPB-188 (before-recording gate, measured time table). Invalidated: none; SPB-166 was already cancelled at Gate 1 and folded into SPB-171/174/175. Deferrable: the ready queue (SPB-111, SPB-143, SPB-154) is unrelated and stays. Assumptions: no decision records exist (planning/decisions/ is absent).
