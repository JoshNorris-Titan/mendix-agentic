---
id: SPB-167
title: screen-demo audit 2 — safer, steadier, sharper videos that never get longer
type: epic
status: done
priority: P1
epic: 
estimate: XL
assignee: josh
labels: [screen-demo]
depends_on: []
requested_by: 
---



# SPB-167 — screen-demo audit 2 — safer, steadier, sharper videos that never get longer

## Context

Audit of 2026-12-15 by eight no-context agents after 2.33.0; findings page planning/reviews/screen-demo-audit-2.html. Josh 2026-12-15: name/personal-data checks run only on production (dev and test hold test data), and nothing may make a video longer. Groups the fixes from that audit into shippable stories, done in one session and shipped as one mendix-agentic release.

## Acceptance criteria

- [x] Every child story is done or cancelled with a reason
- [x] Shipped as one mendix-agentic release with release moved and checked with git ls-remote
- [x] The Titan Time invoice-month help video is re-recorded on dev with the new release, look only, CHECKS OK, and is no longer than the 57.9 s 2.33.0 take

## Notes

Released: 2.34.0 (tag mendix-agentic--v2.34.0, 752a5ab) and 2.34.1 (6934f3e), release branch checked with git ls-remote each time. 2.34.1 fixes 2.34.0's colour rounding (white Y 234 U/V 127), found on the dev re-record; test holds white at 235/128/128.
Full plugin suite before 2.34.0: 902 tests, 896 pass, 0 fail, 6 skipped; screen-demo files before 2.34.1: 79/79.
Fresh no-context review: 1 important (Close/Cancel removal plus unnamed microflow calls let a "Close ticket" save on Mendix 11) and 3 minor (re-run lost kept frames and the last good files; poster failure hid a good MP4; missing subtitles crashed the summary page), all fixed with tests shown able to fail.
Re-record: hr-which-invoice-month-a-week-belongs-to on Titan Time dev, look only, 2.34.1: 53.3 s (was 57.96 s), CHECKS OK, WebM 3.9 MB (was about 24 MB). Evidence page: C:\Users\josh52\Desktop\artifacts\spb-167-evidence.html (copy in planning/reviews/).

Close-out (2026-12-16, approved by Josh): the twelve built children are done. The unbuilt ideas SPB-179 to SPB-184 and the follow-ups SPB-186 to SPB-188 moved to the backlog epic SPB-189 so this epic closes with every child done. Retro: what closed is the safety, trim, checker, media and docs work, released as 2.34.0 and 2.34.1 and proved on a dev re-record (53.3 s vs 58.0 s). Surprises: the Mendix 10/11 request shapes (SPB-185) slipped past the old look-only guard, and the signal was there earlier (the fixture did not speak Mendix 11 until SPB-176). The 2.34.0 colour shift was caught only by measuring a pixel on the re-record, so 2.34.1 followed. No decision records to supersede. Ready going into the next epic is non-empty: SPB-111, SPB-143, SPB-154.
