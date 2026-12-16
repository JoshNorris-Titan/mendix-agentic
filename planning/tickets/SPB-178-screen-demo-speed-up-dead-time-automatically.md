---
id: SPB-178
title: screen-demo — speed up dead time automatically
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



# SPB-178 — screen-demo — speed up dead time automatically

## Context

Audit of 2026-12-15 by eight no-context agents after 2.33.0; findings page planning/reviews/screen-demo-audit-2.html. Josh 2026-12-15: name/personal-data checks run only on production (dev and test hold test data), and nothing may make a video longer. A new idea from the audit's outside-practice review, filed as its own story so Josh can pick it. Waits for the app (loading, saving) show a still screen that only costs the viewer time.

## Acceptance criteria

- [x] Stretches where nothing moves and no caption is changing, longer than 1.5 s, are sped up in the MP4 with the subtitles and chapters re-timed to match
- [x] The re-recorded invoice video is shorter than its 2.33.0 take with this on
- [x] A setting turns it off

## Notes

Evidence (2026-12-15, test/screen-demo-media.test.mjs):
- finishMp4 finds still stretches (freezedetect), plays their middle 4x, keeps 0.4 s at each end and each caption/chapter's reading time; embedded subtitles and chapters re-timed (test).
- speedUp:false turns it off (test); export.mjs only with --speed-up; startDemo({speedUp}) wired in demo-lib.
- Stand-in for criterion 2: the 2.33.0 invoice take run through finishMp4 went 58.0 s to 54.85 s; fixture 39.88 s to 35.84 s. Criterion 2 waits for the re-record after release.
- Note: the .vtt beside the WebM is not re-timed (the WebM isn't sped up).

Invoice-month video re-recorded on dev with 2.34.1: 53.3 s MP4 against 58.0 s for 2.33.0 (5.9 s of still screen sped up), CHECKS OK. Evidence page: C:\Users\josh52\Desktop\artifacts\spb-167-evidence.html (copy in planning/reviews/).

Close-out (2026-12-16, approved by Josh on planning/reviews/spb-167-evidence.html; shipped in 2.34.0 and 2.34.1). Discovered: work found on the way is filed as SPB-186 (masked field saved with its mask), SPB-187 (spike: read which microflows save from the model) and SPB-188 (before-recording gate, measured time table). Invalidated: none; SPB-166 was already cancelled at Gate 1 and folded into SPB-171/174/175. Deferrable: the ready queue (SPB-111, SPB-143, SPB-154) is unrelated and stays. Assumptions: no decision records exist (planning/decisions/ is absent).
