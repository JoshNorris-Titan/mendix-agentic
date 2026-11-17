---
id: SPB-036
title: Reconnect to Studio Pro automatically after the suite opens it
type: story
status: in-progress
priority: P2
epic: 
estimate: M
assignee: josh
labels: [mcp, open-studio-pro]
depends_on: [SPB-035]
requested_by: 
---


# SPB-036 — Reconnect to Studio Pro automatically after the suite opens it

## Context

After the suite opens Studio Pro for a session, Josh still has to type `/mcp` to get the mendix tools. He wants the
session to connect on its own. The approach depends on SPB-035's findings.

## Acceptance criteria

- [ ] Starting a session in a suite workspace with the app closed ends with the mendix tools usable, without Josh typing `/mcp`: after the launch the session is told to ToolSearch the mendix tools itself (SPB-035 option A), and only to ask Josh for `/mcp` if they still don't load
- [ ] No message in the suite still tells Josh to reconnect with `/mcp` as the normal step (hooks, open-studio-pro skill, docs), and tests assert the new wording
- [ ] Proven on the throwaway app, with the evidence recorded here
- [ ] Shipped as a mendix-agentic release: version bump, CHANGELOG entry saying what each project must do, tests pass
- [ ] Reviewed by a fresh subagent with no session context; its findings addressed
- [ ] `planning/research-notes.md` (and its html) and the open-studio-pro docs updated

## Notes

Depends on SPB-035, which chose option A (native): no `.mcp.json` change, no stand-in server. Gate 1: planning/reviews/spb-035-036-gate-1.html
