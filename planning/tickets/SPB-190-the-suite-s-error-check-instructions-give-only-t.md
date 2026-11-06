---
id: SPB-190
title: "The suite's error-check instructions give only the 11.15 argument shape"
type: bug
status: in-progress
priority: P2
epic: SPB-097
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-190 — The suite's error-check instructions give only the 11.15 argument shape

## Context

From SPB-162 (2026-11-05): 11.12.x refuses filters.documentNamePrefix and {} (documents list required; no whole-app check). Still 11.15-only: hooks/error-gate.mjs:59 (block message), studio-pro-authoring/SKILL.md:39, agents/model-reviewer.md:112, reference/domain-model.md, microflows.md, expressions-and-errors.md, scripts/check-all.mjs:69. Give both shapes by version, as the starter now does (new-mendix-project/reference/manual-steps.md 'The whole-app error check').

## Acceptance criteria

- [ ] 

## Notes
