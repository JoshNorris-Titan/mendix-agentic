---
id: SPB-176
title: screen-demo — a test app that behaves like Mendix
type: chore
status: done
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

- [x] The fixture changes pages without a reload and has a Data grid 2, a loading combo box, editable inputs holding names, a strict sign-in and save and delete requests the guard can see
- [x] Reel, before/after, MP4 and GIF export run end to end in tests and their outputs are checked with ffprobe
- [x] The sign-in cut is tested on a real recording (the first frame after the cut is not the sign-in page)
- [x] The full screen-demo suite passes twice in a row

## Notes

Evidence (2026-12-15; node --test plugins/mendix-agentic/test/screen-demo*.test.mjs run twice, 57/57 pass both times):
- Fixture (test/fixtures/screen-demo-app/server.mjs, rewritten): page changes without reload, Data grid 2 with server rows/filter/sort, loading single and multi-select combo boxes, radios, editable inputs/textarea/placeholders/tooltips/aria/alt/title holding names, strict sign-in, Mendix-style save/delete requests logged. Tests "helpers on a Mendix-like page..." and "the stand-in's sign-in is strict..." pass.
- Reel, before/after, MP4 and GIF export run end to end in test/screen-demo-media.test.mjs (13/13), outputs checked with fileInfo (ffmpeg -i; ffmpeg-static has no ffprobe).
- Sign-in cut tested on a real recording: "the sign-in cut on a real recording..." checks the first frame after the cut is the weeks page, and "keeping the sign-in" asserts the opposite.

Close-out (2026-12-16, approved by Josh on planning/reviews/spb-167-evidence.html; shipped in 2.34.0 and 2.34.1). Discovered: work found on the way is filed as SPB-186 (masked field saved with its mask), SPB-187 (spike: read which microflows save from the model) and SPB-188 (before-recording gate, measured time table). Invalidated: none; SPB-166 was already cancelled at Gate 1 and folded into SPB-171/174/175. Deferrable: the ready queue (SPB-111, SPB-143, SPB-154) is unrelated and stays. Assumptions: no decision records exist (planning/decisions/ is absent).
