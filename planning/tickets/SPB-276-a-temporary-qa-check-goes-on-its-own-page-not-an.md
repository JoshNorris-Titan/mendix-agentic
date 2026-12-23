---
id: SPB-276
title: A temporary QA check goes on its own page, not an existing one
type: task
status: in-progress
priority: P3
epic: 
estimate: S
assignee: josh
labels: [workflow]
depends_on: []
requested_by: 
---

# SPB-276 — A temporary QA check goes on its own page, not an existing one

## Context

Found by the ROLE-2 test ticket (SPB-251, 2026-12-22). QA put a temporary button on the home page to run a check, then removed it. The page came back
the same, but its internal ids had all changed, so it showed as changed in the commit and Josh had to be asked about it.

## Acceptance criteria

- [ ] The Solution Architect and QA texts say a temporary check goes on its own throwaway page, deleted afterwards.
- [ ] On the throwaway, a check done that way leaves no existing page in the change list.

## Notes

- How such a page is opened without touching navigation (a page URL, for one) has to be settled first.
