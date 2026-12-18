---
id: SPB-212
title: "revive.mjs's not-closed message still says to save and close Studio Pro"
type: chore
status: in-progress
priority: P3
epic: 
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-212 — revive.mjs's not-closed message still says to save and close Studio Pro

## Context

From SPB-139 (2026-12-18). revive.mjs's notClosed message says 'Hand it to Josh: save and close it in Studio Pro, then run this again', though answering the save prompt is enough (Discard closed it in SPB-097). The docs now quote it exactly, and a starter test checks them against it, so a rewording must update both docs.

## Acceptance criteria

- [ ] The message says to answer the save prompt (Discard closes it; with no prompt showing, close it by hand)
- [ ] The two docs' quotes and the SPB-139 starter test are updated and pass
- [ ] 

## Notes
