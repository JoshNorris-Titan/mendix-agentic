---
id: SPB-170
title: "The design-options check uses the starter's screen rules on every project"
type: bug
status: in-progress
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

- [ ] 

## Notes
