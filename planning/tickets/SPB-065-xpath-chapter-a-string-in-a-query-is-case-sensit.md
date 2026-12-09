---
id: SPB-065
title: "xpath chapter: a string '=' in a query is case-sensitive on PostgreSQL"
type: task
status: in-review
priority: P3
epic: 
estimate: S
assignee: josh
labels: [studio-pro-authoring, webcoquote]
depends_on: []
requested_by: 
---

# SPB-065 — xpath chapter: a string '=' in a query is case-sensitive on PostgreSQL

## Context

WebCoQuote 2026-12-07 (scan-fixes): a tidy-up replaced a vendor duplicate-name check that compared toLowerCase(trim(name)) over every vendor with one retrieve [VendorName = $TrimmedName]. On the local PostgreSQL that comparison is case-sensitive, so 'NORTHGATE steel supply' was saved beside 'Northgate Steel Supply'. Caught on the demo recording; fixed with a contains() retrieve plus a lower-case list Find. Josh approved adding the trap to the XPath chapter (Gate 6 process lesson).

## Acceptance criteria

- [x] plugins/mendix-agentic/skills/studio-pro-authoring/reference/xpath.md, Common mistakes: a row on moving a case-insensitive check into a query (added 2026-12-07 from the WebCoQuote session).
- [ ] Shipped in a plugin release (version bump, CHANGELOG entry, release branch moved).

## Notes

The chapter is edited in the working tree but not committed or released, as with SPB-064. A session in this repo releases it.
