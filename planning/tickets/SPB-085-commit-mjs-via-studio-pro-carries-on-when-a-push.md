---
id: SPB-085
title: commit.mjs --via studio-pro carries on when a push fails outright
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

# SPB-085 — commit.mjs --via studio-pro carries on when a push fails outright

## Context

From the 2.24.0 changelog review (2026-12-09): commit.mjs:118-120 parks when the connection push times out or waits on the sign-in box, but a push that returns ok:false with no timeout and no box falls through and the run carries on with an unpushed commit. Pre-existing; park on any failed push.

## Acceptance criteria

- [ ] 

## Notes
