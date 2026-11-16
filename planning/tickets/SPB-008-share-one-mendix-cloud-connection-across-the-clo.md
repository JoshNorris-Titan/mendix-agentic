---
id: SPB-008
title: Share one Mendix Cloud connection across the cloud skills
type: chore
status: in-progress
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

- [ ] One shared Deploy API client in lib/ used by all four skills
- [ ] Plugin tests pass
- [ ] Diff reviewed by a fresh no-context subagent

## Notes
