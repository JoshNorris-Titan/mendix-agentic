---
id: SPB-166
title: "screen-demo — mask the tab overlay and give deployment-summary's example spec mp4"
type: chore
status: ready
priority: P3
epic: SPB-155
estimate: S
assignee: josh
labels: [screen-demo]
depends_on: []
requested_by: 
---


# SPB-166 — screen-demo — mask the tab overlay and give deployment-summary's example spec mp4

## Context

From the SPB-155 review (2026-12-15): two small findings were left unfixed in 2.33.0. (1) d.tab() draws an overlay naming the open tab, and that overlay's text isn't run through the hide/mask rules, so a masked word could show there. (2) deployment-summary's example spec still names .webm files although §6 now copies .mp4 too. Neither breaks a recording today.

## Acceptance criteria

- [ ] Text in the d.tab() overlay goes through the same hide and mask rules as the page, shown by a live test that masks a word in a tab title
- [ ] deployment-summary's example spec names .mp4 files, and its tests still pass

## Notes
