---
id: SPB-014
title: Drop the commit-ask line from Ameristar, DataConnect and Purchasing CLAUDE.md
type: chore
status: in-progress
priority: P1
epic: 
estimate: S
assignee: josh
labels: [rollout]
depends_on: []
requested_by: 
---

# SPB-014 — Drop the commit-ask line from Ameristar, DataConnect and Purchasing CLAUDE.md

## Context

Split from SPB-007. Suite 2.4.0 removed the commit-ask rule, but Ameristar Orion X (CLAUDE.md:14), DataConnect (CLAUDE.md:16-23) and Purchasing (CLAUDE.md:17-24) still tell Claude that Josh commits himself unless he says "commit as you go". Project rules win over the suite, so until reworded those projects keep the old rule, and "commit as you go" now does nothing.

## Acceptance criteria

- [ ] The commit-ask wording is removed or reworded in each of the three project CLAUDE.md files, with Josh's go-ahead
- [x] Each project is on mendix-agentic 2.4.0

## Notes

**2026-11-17.** All three are on suite 2.8.1 (installed_plugins.json: Ameristar Orion X, DataConnect, Purchasing all 2.8.1, updated 2026-11-17), so criterion 2 holds. Found at Gate 1: DataConnect and Purchasing also say "Josh saves; never press Ctrl+S", which overrides the suite saving Studio Pro itself (2.9.0, SPB-020); asked on the Gate 1 page (planning/reviews/spb-014-gate-1.html).
