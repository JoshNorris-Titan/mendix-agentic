---
id: SPB-170
title: "The design-options check uses the starter's screen rules on every project"
type: bug
status: in-review
priority: P3
epic: SPB-097
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-170 — The design-options check uses the starter's screen rules on every project

## Context

Found on SPB-144 (2026-11-04). workflows/design-options.js checks every proposed design against a fixed RULES text: the starter's screen rules, written for Studio Pro 11.15. On Titan Time or WebCoQuote (11.12.2, their own styling rules) a design that follows the project's rules can be marked down for breaking the starter's. Same fix as SPB-144 gave the reviewer: the starter's rules only for conventions: "starter", otherwise the project's rule files (lib/settings.mjs review).

## Acceptance criteria

- [x] The starter's screen rules apply only to a project with `conventions: "starter"`
- [x] Any other project designs to its own rule files and the checker doesn't flag starter-only rules
- [x] If the project facts aren't passed, each agent fetches them itself
- [x] The design-options skill passes the facts to the workflow

## Notes

Evidence 2026-11-05: merged in 4221e26 (commit 9b4a453). New test/design-options.test.mjs 4/4 (starter, own-rules, missing facts, skill passes facts); tt-proof's real facts and the resulting check prompt (no Atlas/grid-table rules) in planning/reviews/spb-170-evidence/. Connection limits and WCAG 2.2 AA kept for every project. Fresh-context review: met. Ships in the wave-1 suite release.
