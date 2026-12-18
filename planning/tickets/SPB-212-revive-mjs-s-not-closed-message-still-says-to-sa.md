---
id: SPB-212
title: "revive.mjs's not-closed message still says to save and close Studio Pro"
type: chore
status: in-review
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

- [x] The message says to answer the save prompt (Discard closes it; with no prompt showing, close it by hand)
- [x] The two docs' quotes and the SPB-139 starter test are updated and pass

## Notes
- 2026-12-18 (wave 3): merged 39a5ee9 (a548fac, review fix feab2c2). revive.mjs:262 notClosed now ends "Hand it to Josh: answer Studio Pro's save prompt (Discard closes it; with no prompt showing, close it by hand), then run this again". Quotes updated in open-studio-pro SKILL.md, the starter's new-mendix-project manual-steps.md and (after review) planning/research-notes.md; the SPB-139 starter test checks all three word for word. Changed tests 57/57 (`SPB-214-evidence/a8b9-review-fix-changed-files.txt`). No-context review: met; its finding (research-notes still quoted the old text) fixed.
