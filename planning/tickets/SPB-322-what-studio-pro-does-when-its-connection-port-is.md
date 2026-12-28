---
id: SPB-322
title: What Studio Pro does when its connection port is taken is written down per version
type: spike
status: cancelled
priority: P3
epic: 
estimate: 
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-322 — What Studio Pro does when its connection port is taken is written down per version

## Context

Found by SPB-304. 11.13.0 and 11.17.0 didn't move to another port when theirs was taken; SPB-260's notes and `busy-port.test.mjs` say they do. Untried: two Studio Pros sharing one port, one on localhost and one on 127.0.0.1.

## Acceptance criteria

- [ ] For each of the 16 versions, or each group that behaves alike, it is known whether it moves, from a run
- [ ] The docs, SPB-260's note and busy-port.test.mjs match
- [ ] The localhost and 127.0.0.1 case was run

## Notes

**Cancelled 2026-12-28 by Josh.** It means runs across up to 16 versions, mostly to correct notes, and the suite already guards the port and checks it on opening. SPB-260's note is corrected instead.
