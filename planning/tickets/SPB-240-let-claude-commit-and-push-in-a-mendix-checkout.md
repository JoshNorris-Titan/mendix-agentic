---
id: SPB-240
title: Let Claude commit and push in a Mendix checkout when Josh explicitly says to
type: story
status: in-progress
priority: P1
epic: SPB-097
estimate: M
assignee: josh
labels: [suite, git, webcoquote]
depends_on: []
requested_by: 
---

# SPB-240 — Let Claude commit and push in a Mendix checkout when Josh explicitly says to

## Context

Josh, 2026-11-06 - on projects like WebCoQuote he wants to be able to tell Claude to commit, push and similar, and have it do so. Today the suite's git guard refuses every git change in a Mendix checkout outright (hooks/guard-git.mjs, 'allows read-only git only'), core.md says never commit or push in the checkout, and the WebCoQuote memory says nothing outward-facing happens there without Josh. So even an explicit instruction is refused.

## Acceptance criteria

- [ ] 

## Notes
