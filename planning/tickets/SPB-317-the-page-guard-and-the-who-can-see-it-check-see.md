---
id: SPB-317
title: The page guard and the who-can-see-it check see pages changed with ped_update_document
type: task
status: in-progress
priority: P2
epic: 
estimate: 
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-317 — The page guard and the who-can-see-it check see pages changed with ped_update_document

## Context

Found by SPB-308. The docs now recommend `ped_update_document` for small changes to a page with a Data grid 2, since it keeps the grid's styling. The page guard keeps no before-copy of such a page and compares nothing, and `role-visibility.mjs check` says "No page written since" or leaves the page out. Until then the docs say to take a snapshot before and compare after. It needs the after-write hook's matcher, `page-guard revert` (which works from recorded patches), and a full page read before each such write.

## Acceptance criteria

- [ ] A page changed with ped_update_document gets a before-copy, and what was lost is reported as for the other page tools
- [ ] role-visibility.mjs check includes that page
- [ ] The extra time per write is measured and written down

## Notes
