---
id: SPB-007
title: Remove the commit-permission rule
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

# SPB-007 — Remove the commit-permission rule

## Context

Josh decided (2026-11-16) to remove the rule that Claude only commits when he asks, so committing is easy when he asks; commits are easy for him to undo. From the 2026-11-16 cut review; Josh approved going ahead with all of it.

## Acceptance criteria

- [x] The commit-only-when-asked rule removed from version-control and the ~13 files that repeat it
- [x] guard-vc no longer blocks a commit for lack of a fresh ask (push and branch changes keep their current behaviour unless Josh says otherwise)
- [x] Docs and tests updated; plugin tests pass
- [x] Diff reviewed by a fresh no-context subagent

## Notes

**Evidence (2026-11-16).** Rule removed from core.md, settings, README, version-control, gate-2, vc.mjs; guard-vc lets a commit through without an ask (new test passes); push/pull/switch/new branch still need an ask. Project CLAUDE.md follow-up split to SPB-014. Shipped in mendix-agentic 2.4.0 / mendix-starter 2.1.0 (tags pushed 2026-11-16, main at 5e08d36). `node --test plugins/mendix-agentic/test/*.test.mjs` → 464 pass, 0 fail; `node --test test/starter-workspace.test.mjs` (starter) → 8 pass, 0 fail. Fresh no-context reviews: f21db80..0fd6418 (findings fixed in 0fd6418: builder-scope crash now asks; starter docs drop the naming hook) and 0fd6418..1cad058 (findings fixed in 5e08d36: deployed sign-in settings kept for Titan Time; changelog names the projects whose CLAUDE.md must drop the commit-ask line, and lists push as still needing an ask).
