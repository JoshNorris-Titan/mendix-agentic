---
id: SPB-004
title: Drop the write-time naming check
type: chore
status: done
priority: P2
epic: 
estimate: 
assignee: josh
labels: [suite, cut-review]
depends_on: []
requested_by: 
---

# SPB-004 — Drop the write-time naming check

## Context

The Gate 4 reviewer already applies every naming rule; only Ameristar sets naming.rules. Josh prefers lighter checks. From the 2026-11-16 cut review; Josh approved going ahead with all of it.

## Acceptance criteria

- [x] hooks/naming-check.mjs removed, with its hooks.json entry, its import in before-write and its tests
- [x] rules/naming.json kept for the reviewer; docs that describe the write-time check updated
- [x] Plugin tests pass
- [x] Diff reviewed by a fresh no-context subagent

## Notes

**Evidence (2026-11-16).** naming-check.mjs, its hooks.json entry and tests removed; rules/naming.json kept; model-reviewer.md, README, starter scaffold-model-structure updated (grep for naming-check finds only the six-gates absence assertion). Shipped in mendix-agentic 2.4.0 / mendix-starter 2.1.0 (tags pushed 2026-11-16, main at 5e08d36). `node --test plugins/mendix-agentic/test/*.test.mjs` → 464 pass, 0 fail; `node --test test/starter-workspace.test.mjs` (starter) → 8 pass, 0 fail. Fresh no-context reviews: f21db80..0fd6418 (findings fixed in 0fd6418: builder-scope crash now asks; starter docs drop the naming hook) and 0fd6418..1cad058 (findings fixed in 5e08d36: deployed sign-in settings kept for Titan Time; changelog names the projects whose CLAUDE.md must drop the commit-ask line, and lists push as still needing an ask).
