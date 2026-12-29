---
id: SPB-317
title: The page guard and the who-can-see-it check see pages changed with ped_update_document
type: task
status: done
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

- [x] A page changed with ped_update_document gets a before-copy, and what was lost is reported as for the other page tools
- [x] role-visibility.mjs check includes that page
- [x] The extra time per write is measured and written down

## Notes

**Closed 2026-12-28, evidence:**

- #1: live on 11.12.6, 11.15.0 and 11.16.1: address, roles, class, pop-up size, name, title and a removed widget were kept before and reported after; `page-guard.mjs revert` put them back, except a Data grid 2's column styling, which it says. `planning/reviews/spb-317-evidence/` (`live-*` to `live9-*`).
- #2: `live8-11.15.0.txt`: after a rebuild the check reported a button's roles changing. Both changed pages are listed on 11.16.1.
- #3: in `tested-limits.md`: about 2 s on a page, 0.1 s on other documents; a `pg_patch_page` up to 11.16 about 1 s more.
- Two fresh reviews (2nd: 2 high, 3 medium, 5 low), all handled; the orchestrator reran the second one's probes before the merge. 11.12.2 not run. Not filed: `ped_delete_document` (11.16) has no guard, but SPB-308 found it doesn't work there.
- Released in mendix-agentic 3.8.0 (commit 22d8f141, 2026-12-28), where every test passes: 2089 suite, 32 starter, 176 planning tools, none skipped.
