---
id: SPB-283
title: Check whether an accepted prompt suggestion counts as a typed Portal yes
type: bug
status: in-progress
priority: P2
epic: 
estimate: 
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-283 — Check whether an accepted prompt suggestion counts as a typed Portal yes

## Context

Found by SPB-280 (2026-12-23). Claude Code can suggest Josh's next message, and Tab then Enter sends it (marked suggestion_accepted in the transcript). A suggested yes with the code may count as typed in hooks/portal-yes.mjs. Not tested.

## Acceptance criteria

- [ ] 

## Notes
