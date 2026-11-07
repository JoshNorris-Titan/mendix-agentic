---
id: SPB-250
title: Open Studio Pro and set its MCP port automatically when a session starts
type: story
status: in-progress
priority: P2
epic: SPB-097
estimate: M
assignee: josh
labels: [suite, launch]
depends_on: []
requested_by: 
---

# SPB-250 — Open Studio Pro and set its MCP port automatically when a session starts

## Context

Josh asked (2026-11-07) that a new session in a Mendix workspace, when it needs the app open, launches Studio Pro on the app and sets the MCP port by itself, instead of Josh running /open-studio-pro by hand. The launcher already exists (skills/open-studio-pro, with its refusal checks). The catch is SPB-076: a session connects to Studio Pro's MCP server once, at start, and a session that started before Studio Pro answered has no mendix tools. So the design has to get the connection to the session, not just open Studio Pro.

## Acceptance criteria

- [ ] 

## Notes
