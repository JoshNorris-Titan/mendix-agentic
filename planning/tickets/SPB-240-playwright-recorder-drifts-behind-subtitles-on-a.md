---
id: SPB-240
title: Playwright recorder drifts behind subtitles on a busy machine in real demos
type: spike
status: in-progress
priority: P3
epic: 
estimate: M
assignee: josh
labels: [screen-demo]
depends_on: []
requested_by: 
---

# SPB-240 — Playwright recorder drifts behind subtitles on a busy machine in real demos

## Context

SPB-236 found Playwright 1.61.1's recorder drops misordered frames and then repeats the last frame over filled slots, so under load the video drifts 0.4-0.9 s behind the subtitles as the recording goes on. The default capture (screencast) is not affected; capture playwright and the fallback are. SPB-236 made the test wait for a quiet machine and documented the limit. Decide: warn when the end card's lag differs from the start card's, or drop or replace the fallback (for example with page.screencast frames that carry stamps). Demo videos must not get longer.

## Acceptance criteria

- [ ] 

## Notes
