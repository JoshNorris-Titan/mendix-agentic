---
id: SPB-012
title: Shorten the suite changelog
type: chore
status: ready
priority: P2
epic: 
estimate: 
assignee: josh
labels: [suite, cut-review]
depends_on: []
requested_by: 
---

# SPB-012 — Shorten the suite changelog

## Context

CHANGELOG.md is ~1,800 lines across 53 releases. From the 2026-11-16 cut review; Josh approved going ahead with all of it.

## Acceptance criteria

- [ ] Older entries moved to CHANGELOG-archive.md, recent minor versions kept
- [ ] upgrade-suite still shows what a project gets (checked against how it reads the file)
- [ ] Diff reviewed by a fresh no-context subagent

## Notes
