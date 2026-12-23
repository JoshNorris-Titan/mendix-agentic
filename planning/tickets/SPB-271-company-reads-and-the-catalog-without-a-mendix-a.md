---
id: SPB-271
title: Company reads and the Catalog without a Mendix Admin
type: story
status: in-progress
priority: P3
epic: SPB-263
estimate: S
assignee: josh
labels: []
depends_on: [SPB-265]
requested_by: 
---

# SPB-271 — Company reads and the Catalog without a Mendix Admin

## Context

What is left of the planned portal-company skill, since Josh isn't a Mendix Admin: audit logs, project categories (read only) and the Catalog.

## Acceptance criteria

- [ ] Covers only the parts SPB-264 showed working; the rest is listed with the reason
- [ ] Catalog changes are limited to entries Josh owns
- [ ] Ships as a plugin release with tests against a local stand-in, a changelog entry and updated docs

## Notes

- Cancel this if SPB-264 shows none of it works or Josh wouldn't use it.
- The parts that need an Admin are listed in SPB-263.
