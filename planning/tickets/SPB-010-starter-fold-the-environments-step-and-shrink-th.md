---
id: SPB-010
title: Starter — fold the environments step and shrink the widget snapshot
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

# SPB-010 — Starter — fold the environments step and shrink the widget snapshot

## Context

scaffold-environments is a whole skill for one templated doc; widget-dom-snapshot.json is 1,839 lines. From the 2026-11-16 cut review; Josh approved going ahead with all of it.

## Acceptance criteria

- [x] scaffold-environments folded into another step and its folder removed; new-mendix-project updated
- [x] widget-dom-snapshot.json removed or cut to what is read (checked by grep first)
- [x] Starter version bumped with a CHANGELOG entry; starter tests pass
- [x] Diff reviewed by a fresh no-context subagent

## Notes

**Evidence (2026-11-16).** scaffold-environments folded into new-mendix-project step 9; widget-dom-snapshot.json 1,839 → 45 lines (hash per widget; PASS on 11.15.0); starter 2.1.0 with CHANGELOG; starter tests 8/8. Shipped in mendix-agentic 2.4.0 / mendix-starter 2.1.0 (tags pushed 2026-11-16, main at 5e08d36). `node --test plugins/mendix-agentic/test/*.test.mjs` → 464 pass, 0 fail; `node --test test/starter-workspace.test.mjs` (starter) → 8 pass, 0 fail. Fresh no-context reviews: f21db80..0fd6418 (findings fixed in 0fd6418: builder-scope crash now asks; starter docs drop the naming hook) and 0fd6418..1cad058 (findings fixed in 5e08d36: deployed sign-in settings kept for Titan Time; changelog names the projects whose CLAUDE.md must drop the commit-ask line, and lists push as still needing an ask).
