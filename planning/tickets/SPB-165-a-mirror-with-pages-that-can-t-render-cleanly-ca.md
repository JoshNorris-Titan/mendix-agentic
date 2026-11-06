---
id: SPB-165
title: "A mirror with pages that can't render cleanly can still keep reference pictures for the rest"
type: story
status: in-progress
priority: P2
epic: SPB-097
estimate: M
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-165 — A mirror with pages that can't render cleanly can still keep reference pictures for the rest

## Context

Found by SPB-104 (2026-11-04) on the Ameristar proof copy: npm run diff -- --update-reference is all or nothing, so one page that can't be shot cleanly writes no set at all. Main.AIExtraction_Review_Dashboard fails with 2 unresolved markers: its sample data's defaultRole RoleA is not a user role of the app (Administrator, ConfigurationAdmin, Operations, Anonymous), and lstFields has a Pages$ListViewXPathSource without an entity. Titan Time's 65 pages are all clean, so it never hit this. Gate 3 (suite 1.12.0) names the page and carries on without the comparison. Wanted: a set that leaves such pages out and lists them, without breaking the rule that a set is shot with one theme (a partial set must not rot). Separately, Ameristar's sample data naming RoleA is a project fix for its own move (SPB-102).

## Acceptance criteria

- [ ] 

## Notes
