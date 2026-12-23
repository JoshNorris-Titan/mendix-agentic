---
id: SPB-275
title: "The access-rule helper can't add a rule to a memory-only entity"
type: bug
status: in-progress
priority: P3
epic: 
estimate: S
assignee: josh
labels: [security]
depends_on: []
requested_by: 
---

# SPB-275 — The access-rule helper can't add a rule to a memory-only entity

## Context

Found on 2026-12-22 by the ROLE-1 test ticket on the throwaway (SPB-251). `access-rules.mjs --new-rule` always asks for `--xpath`
(`lib/access-rules-core.mjs:236`), but Mendix takes no row constraint on a non-persistable entity. The session had to write the rule
directly and read it back by hand, so the helper's own checks were skipped.

## Acceptance criteria

- [ ] `--new-rule` on a non-persistable entity works without `--xpath`, and refuses one if given (tested).
- [ ] A persistable entity, or one that can't be told, still needs `--xpath` (tested).
- [ ] The security chapter says so.

## Notes

- `persistableOf` in the same file already tells the two apart.
