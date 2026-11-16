---
id: SPB-014
title: Drop the commit-ask line from Ameristar, DataConnect and Purchasing CLAUDE.md
type: chore
status: ready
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
- [ ] Each project is on mendix-agentic 2.4.0

## Notes
