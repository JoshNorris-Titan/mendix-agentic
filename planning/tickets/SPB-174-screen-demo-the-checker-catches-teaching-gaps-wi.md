---
id: SPB-174
title: screen-demo — the checker catches teaching gaps without adding time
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



# SPB-174 — screen-demo — the checker catches teaching gaps without adding time

## Context

Audit of 2026-12-15 by eight no-context agents after 2.33.0; findings page planning/reviews/screen-demo-audit-2.html. Josh 2026-12-15: name/personal-data checks run only on production (dev and test hold test data), and nothing may make a video longer. In the re-made invoice video a 13 s stretch had actions but no caption, one caption stayed up across three screens and past the change to August, the subtitle file showed the first step over the title card and left out the end card, the end card ghosts over the table, the library's reading-time holds trip its own 8 s nothing-moves check, and a highlight label is shown on screen but not written to the subtitle file. Fixes must cut or shorten, never add time.

## Acceptance criteria

- [x] The checker fails a stretch of more than 6 s with actions but no caption, shown by a test
- [x] A caption ends when the screen changes to a new page, shown by a test
- [x] The subtitle file shows the title over the title card and includes the end card, and the end card no longer ghosts over the page
- [x] A highlight label is written to the subtitle file (replaces SPB-166 second criterion)
- [x] A caption hold the library sets never trips the nothing-moves check; long captions are flagged as too long to read rather than held longer
- [x] No new check adds running time to a passing video

## Notes

Evidence (2026-12-15, 70/70 twice; mutants fail):
- >6 s with actions and no caption fails CHECK FAILED (unit + live).
- A new page heading (no address change, fixture btnDetails) ends the caption.
- Subtitle file: title over the title card, end card included, highlight label written; caption resumes after a card.
- Holds capped at 6 s (MAX_HOLD) under the 8 s still check; longer captions flagged too long to read. holdFor unit test now 6000 ms for 20 words.
- No time added: checks read the finished recording; the only new waits (flash, end hold) are cut off.
- Criterion 3's end-card ghosting part is fixed by construction (end card shows at once, no fade) but the fixture shows no fade either way, so it is checked on the dev re-record.

Dev re-record with 2.34.1 (2026-12-16): the subtitle file shows the title over the title card and includes the end card; the contact sheet's end card (57.1 s) is clean with nothing showing through. The new uncaptioned-stretch check failed the first 2.34.0 take (30-43 s, 4 actions); the script was fixed by moving a caption, no time added. Evidence page: C:\Users\josh52\Desktop\artifacts\spb-167-evidence.html (copy in planning/reviews/).

Close-out (2026-12-16, approved by Josh on planning/reviews/spb-167-evidence.html; shipped in 2.34.0 and 2.34.1). Discovered: work found on the way is filed as SPB-186 (masked field saved with its mask), SPB-187 (spike: read which microflows save from the model) and SPB-188 (before-recording gate, measured time table). Invalidated: none; SPB-166 was already cancelled at Gate 1 and folded into SPB-171/174/175. Deferrable: the ready queue (SPB-111, SPB-143, SPB-154) is unrelated and stays. Assumptions: no decision records exist (planning/decisions/ is absent).
