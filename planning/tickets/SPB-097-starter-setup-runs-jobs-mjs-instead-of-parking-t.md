---
id: SPB-097
title: Starter setup runs jobs.mjs instead of parking the scheduled events
type: story
status: backlog
priority: P3
epic: 
estimate: M
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-097 — Starter setup runs jobs.mjs instead of parking the scheduled events

## Context

From SPB-054 (2026-12-10): a starter setup run has no model service (the workspace template has no autonomous.app/modelPort) and skips Gate 1, so model.mjs's write gate refuses jobs.mjs and the events are parked under Sitting B6. Give setup the model service and a write approval for setup (new-mendix-project SKILL.md, scaffold-workspace).

## Acceptance criteria

- [ ] 

## Notes
