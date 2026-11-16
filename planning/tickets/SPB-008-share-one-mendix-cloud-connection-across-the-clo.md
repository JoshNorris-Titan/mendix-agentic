---
id: SPB-008
title: Share one Mendix Cloud connection across the cloud skills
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

# SPB-008 — Share one Mendix Cloud connection across the cloud skills

## Context

release-runbook, deployment-summary, check-logs and cloud-dev-proof each set up their own Deploy API access. From the 2026-11-16 cut review; Josh approved going ahead with all of it.

## Acceptance criteria

- [x] One shared Deploy API client in lib/ used by all four skills
- [x] Plugin tests pass
- [x] Diff reviewed by a fresh no-context subagent

## Notes

**Evidence (2026-11-16).** lib/mendix-cloud.mjs used by release-runbook, deployment-summary, check-logs; cloud-dev-proof has no script and uses them (test checks). mendix-cloud.test.mjs 6 tests pass. Shipped in mendix-agentic 2.4.0 / mendix-starter 2.1.0 (tags pushed 2026-11-16, main at 5e08d36). `node --test plugins/mendix-agentic/test/*.test.mjs` → 464 pass, 0 fail; `node --test test/starter-workspace.test.mjs` (starter) → 8 pass, 0 fail. Fresh no-context reviews: f21db80..0fd6418 (findings fixed in 0fd6418: builder-scope crash now asks; starter docs drop the naming hook) and 0fd6418..1cad058 (findings fixed in 5e08d36: deployed sign-in settings kept for Titan Time; changelog names the projects whose CLAUDE.md must drop the commit-ask line, and lists push as still needing an ask).
