---
id: SPB-271
title: Company reads and the Catalog without a Mendix Admin
type: story
status: done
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

- [x] Covers only the parts SPB-264 showed working; the rest is listed with the reason
- [x] There are no Catalog changes at all: Josh chose lookups only on 2026-12-23
- [x] Ships as a plugin release with tests against a local stand-in, a changelog entry and updated docs

## Notes

- Cancel this if SPB-264 shows none of it works or Josh wouldn't use it.
- The parts that need an Admin are listed in SPB-263.

**Evidence (2026-12-23)**
- Real: `planning/reviews/spb-271-evidence/real-lookups.txt`, and the audit log once more with the last code. What isn't covered is listed with its reason in the skill.
- Pretend Mendix: `portal-company.test.mjs`, 24 tests. Not proven for real: the values of a category (this company has none) and paging in a Catalog search.

**Released** in mendix-agentic 3.4.0 (21f5d5dd, 2026-12-23). Whole suite run before it: 1,621 tests, 1,613 passed, 7 skipped, 1 failed and was fixed; what changed after it was run again and passed.
