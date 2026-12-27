---
id: SPB-306
title: Studio Pro boxes that still hold a run up
type: bug
status: in-progress
priority: P3
epic: 
estimate: M
assignee: josh
labels: [versions]
depends_on: []
requested_by: 
---

# SPB-306 — Studio Pro boxes that still hold a run up

## Context

Seen in the version runs: a Sign In box left open for 26 s before it was declined; a Crash Report box on a second Studio Pro (11.17.1, 11.18.0) that keeps it from closing (only the proof closes it, unsent); "WebView2 process failed" when calls keep running out of time.

## Acceptance criteria

- [ ] A Crash Report box is closed unsent by the suite's own close and open scripts, or named with what to do
- [ ] A Sign In box during a commit is declined within 10 s
- [ ] What to do on "WebView2 process failed" is written down, from a real case

## Notes
