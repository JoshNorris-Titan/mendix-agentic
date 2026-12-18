---
id: SPB-211
title: "A screen demo's cut can open mid-fade when the machine is busy"
type: bug
status: in-progress
priority: P3
epic: 
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-211 — A screen demo's cut can open mid-fade when the machine is busy

## Context

From SPB-198 (2026-12-18). Under load, Playwright's recorder and the title card's fade drift from the single lag the screen-demo tool measures at the start: with other runs going, the browser drew the title card about 0.25 s later than the steps' clock said, so the cut's first frames were a blank page, and the line-up test saw 0.05 to 4 s of drift (SPB-198-evidence/lag-diagnostic-under-load.txt). The card could be awaited until it is actually drawn instead of a fixed 450 ms.

## Acceptance criteria

- [x] The title card is waited for until it is drawn (or the lag is measured at the card), shown on a recording made under load
- [x] The recorder-lag test passes on its first recording during a concurrent full run, twice

## Notes
- 2026-12-18 evidence: the cut lag is timed at the card fade, and the page must be steady before the fade (21e6265). Under-load recordings: planning/reviews/SPB-211-evidence/final/recording-under-load.txt, lag 0.10 to 0.11 s "at card fade", and the cut opens on the card, with no blank or mid-fade frames. Frame grabs are in final/under-load-recordings. In both concurrent pairs (planning/reviews/wave3-evidence/pair-{a,b}-{195a3d5,21e6265}.txt) "lag-cut: passed on recording 1 of 3" in every run (lag 0.117 to 0.120 s on 21e6265). Videos are not longer. Reviewed with no context, three rounds.
- 2026-12-18: SPB-198's pair 4 run b failed 'the cut video lines up with the subtitles' at a steady -0.074 s against its 0.05 bound (no retry there); it also failed in the 2026-12-17 baseline. Fix it with the card wait above, or give that test the recorder-lag test's treatment.
