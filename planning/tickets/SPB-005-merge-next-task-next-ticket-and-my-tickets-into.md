---
id: SPB-005
title: Merge next-task, next-ticket and my-tickets into one skill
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

# SPB-005 — Merge next-task, next-ticket and my-tickets into one skill

## Context

Three overlapping skills share board settings and hand work to each other. From the 2026-11-16 cut review; Josh approved going ahead with all of it.

## Acceptance criteria

- [x] One next-task skill covers the project list, the Jira next-ticket path and a list-mine mode; next-ticket and my-tickets folders removed
- [x] Old slash names kept as trigger phrases in the description
- [x] README and any references updated; plugin tests pass
- [x] Diff reviewed by a fresh no-context subagent

## Notes

**Evidence (2026-11-16).** skills/next-ticket and skills/my-tickets removed; next-task has Jira path and list-mine mode; old phrases in its description; next-task.test.mjs checks both. Shipped in mendix-agentic 2.4.0 / mendix-starter 2.1.0 (tags pushed 2026-11-16, main at 5e08d36). `node --test plugins/mendix-agentic/test/*.test.mjs` → 464 pass, 0 fail; `node --test test/starter-workspace.test.mjs` (starter) → 8 pass, 0 fail. Fresh no-context reviews: f21db80..0fd6418 (findings fixed in 0fd6418: builder-scope crash now asks; starter docs drop the naming hook) and 0fd6418..1cad058 (findings fixed in 5e08d36: deployed sign-in settings kept for Titan Time; changelog names the projects whose CLAUDE.md must drop the commit-ask line, and lists push as still needing an ask).
