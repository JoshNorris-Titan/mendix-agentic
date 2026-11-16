---
id: SPB-003
title: Merge the pre-write checks into one hook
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

# SPB-003 — Merge the pre-write checks into one hook

## Context

before-write, model-preflight and builder-scope each start a node process on every mendix write. From the 2026-11-16 cut review; Josh approved going ahead with all of it.

## Acceptance criteria

- [x] One PreToolUse hook runs the before-state record, the app/checkout preflight and the builder-scope check, each part isolated so one failing part does not break the others
- [x] hooks.json updated; plugin tests pass
- [x] Diff reviewed by a fresh no-context subagent

## Notes

**Evidence (2026-11-16).** hooks/pre-write.mjs runs scope, record and preflight in isolated try/catch; hooks.json has one entry for them; test "pre-write: one hook runs…" passes. A crash in scope or preflight asks (0fd6418). Shipped in mendix-agentic 2.4.0 / mendix-starter 2.1.0 (tags pushed 2026-11-16, main at 5e08d36). `node --test plugins/mendix-agentic/test/*.test.mjs` → 464 pass, 0 fail; `node --test test/starter-workspace.test.mjs` (starter) → 8 pass, 0 fail. Fresh no-context reviews: f21db80..0fd6418 (findings fixed in 0fd6418: builder-scope crash now asks; starter docs drop the naming hook) and 0fd6418..1cad058 (findings fixed in 5e08d36: deployed sign-in settings kept for Titan Time; changelog names the projects whose CLAUDE.md must drop the commit-ask line, and lists push as still needing an ask).
