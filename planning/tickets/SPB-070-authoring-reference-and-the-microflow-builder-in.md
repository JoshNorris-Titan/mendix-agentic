---
id: SPB-070
title: "Authoring reference and the microflow builder in 11.17's script form"
type: story
status: in-progress
priority: P2
epic: SPB-066
estimate: L
assignee: josh
labels: []
depends_on: [SPB-067]
requested_by: 
---

# SPB-070 — Authoring reference and the microflow builder in 11.17's script form

## Context

studio-pro-authoring's chapters and mf-build.mjs are written in the JSON shapes ped_create_document took. On 11.17 they need the Lisp form, read from describe.

## Acceptance criteria

- [ ] mf-build builds the 11.17 form for every step kind it supports today; each built flow is created on `throwaway-1117` and passes `mx check`
- [ ] studio-pro-authoring's SKILL.md and chapters say how each job is done on 11.17
- [ ] model-builder, model-reviewer, mendix-microflow-format, mendix-nanoflows and the lint/pre-commit references name the 11.17 tools

## Notes
