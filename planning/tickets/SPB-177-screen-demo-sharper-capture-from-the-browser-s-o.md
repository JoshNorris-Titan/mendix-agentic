---
id: SPB-177
title: "screen-demo — sharper capture from the browser's own frames"
type: story
status: done
priority: P2
epic: SPB-167
estimate: L
assignee: josh
labels: [screen-demo]
depends_on: [SPB-176]
requested_by: 
---



# SPB-177 — screen-demo — sharper capture from the browser's own frames

## Context

Audit of 2026-12-15 by eight no-context agents after 2.33.0; findings page planning/reviews/screen-demo-audit-2.html. Josh 2026-12-15: name/personal-data checks run only on production (dev and test hold test data), and nothing may make a video longer. A new idea from the audit's outside-practice review, filed as its own story so Josh can pick it. Playwright records at about 1 Mbit/s VP8, which blurs small table text.

## Acceptance criteria

- [x] Recordings are captured from the browser's own screencast frames and encoded by the suite, with the Playwright recorder as fallback
- [x] Small table text is legible in a still from the fixture recording at 1920x1080 (contact sheet on the evidence page)
- [x] Running time is unchanged against the old capture of the same script

## Notes

Evidence (2026-12-15, 70/70 twice):
- Default capture is CDP screencast frames encoded by the suite (VP9 1920x1080), lib/capture.mjs; restarts on cross-site navigation; setting startDemo({capture}) / screenDemo.capture; on failure CAPTURE line and Playwright fallback (mutants fail). Frame stamps within about 10 ms of the steps' clock.
- Running time: same script 10.28/10.32 s (Playwright) vs 10.20/10.28 s (screencast); files about 850 KB vs 400 KB (scratchpad evid/timing.json).
- Legibility stills: scratchpad evid/side-by-side.png (old above, new below), still-playwright.png, still-screencast.png. Criterion 2 is ticked once on the evidence page.

Legibility: report table crops from the 2.33.0 and 2.34.1 Titan Time takes side by side on the evidence page (modest gain on small text; old shows smudges). Fixture stills in scratchpad evid/side-by-side.png. Evidence page: C:\Users\josh52\Desktop\artifacts\spb-167-evidence.html (copy in planning/reviews/).

Close-out (2026-12-16, approved by Josh on planning/reviews/spb-167-evidence.html; shipped in 2.34.0 and 2.34.1). Discovered: work found on the way is filed as SPB-186 (masked field saved with its mask), SPB-187 (spike: read which microflows save from the model) and SPB-188 (before-recording gate, measured time table). Invalidated: none; SPB-166 was already cancelled at Gate 1 and folded into SPB-171/174/175. Deferrable: the ready queue (SPB-111, SPB-143, SPB-154) is unrelated and stays. Assumptions: no decision records exist (planning/decisions/ is absent).
