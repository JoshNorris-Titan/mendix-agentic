---
id: SPB-155
title: "The suite tells the main session to read the Studio Pro server's system prompt first"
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

# SPB-155 — The suite tells the main session to read the Studio Pro server's system prompt first

## Context

Found by SPB-138's close-out review (2026-11-04). The projects' old rules said to read `mendix://studio-pro/system-prompt` before the first connection call (the server requires it). In 1.10.0 only `agents/model-builder.md` and `agents/model-reviewer.md` say so; `core.md` and `studio-pro-authoring` don't, so the main session (which writes at the build gate and runs the mirror's port) is never told. WebCoQuote's `CLAUDE.md` carries the rule as a stopgap; Titan Time's cut may have lost it too (check its `main/CLAUDE.md`). Put it in `studio-pro-authoring`'s front page or the core.

## Acceptance criteria

- [ ] 

## Notes
