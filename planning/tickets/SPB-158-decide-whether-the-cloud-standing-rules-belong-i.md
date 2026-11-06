---
id: SPB-158
title: Decide whether the Cloud standing rules belong in every session
type: spike
status: in-progress
priority: P2
epic: SPB-097
estimate: S
assignee: josh
labels: [suite]
depends_on: []
requested_by: 
---

# SPB-158 — Decide whether the Cloud standing rules belong in every session

## Context

From SPB-139's review and evidence (Josh, 2026-11-04: ticket it for the suite). SPB-111's cut moved the standing Cloud rules (never deploy, never use the hosted deploy MCP, read the Portal only read-only through cloud-read.mjs with a GET-only token, never restore a production backup into non-production) out of project CLAUDE.md files into release-runbook and check-logs, which load only on their trigger; core.md doesn't carry them. Brookfield's and Ameristar's cuts both lose them from every session. Also: release-runbook's standing rules point at docs/environments.md, which Brookfield doesn't have.

## Acceptance criteria

- [ ] A decision is recorded: the Cloud standing rules go in the suite core, in each project's rules, or stay in the release skills
- [ ] Whatever is decided is done for Brookfield and Ameristar, including the missing docs/environments.md pointer

## Notes

From SPB-140 (2026-11-04, Ameristar): the same cut dropped Ameristar's "Environments and releases" rules (never restore a production backup into non-production, no secrets in the model or run configurations, read the Portal only through `cloud-read.mjs`, never the hosted deploy MCP, never deploy). Unlike Brookfield, Ameristar has `docs/environments.md`.
