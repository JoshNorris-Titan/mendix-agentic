---
id: SPB-035
title: "Can a session reconnect to Studio Pro's MCP server without typing /mcp?"
type: spike
status: in-progress
priority: P2
epic: 
estimate: M
assignee: josh
labels: [mcp, open-studio-pro]
depends_on: []
requested_by: 
---


# SPB-035 — Can a session reconnect to Studio Pro's MCP server without typing /mcp?

## Context

When a session starts and the app isn't open, the suite's start hook (`hooks/open-on-start.mjs`) opens Studio Pro,
but Claude Code connects to the `mendix` MCP server only once, at startup, so Josh must type `/mcp` and reconnect.
Holding startup until the server answered was already tried and failed (see the comment in that hook). Josh asked
(2026-11-16) for the reconnect to happen on its own. This spike finds out what Claude Code allows; SPB-036 builds it.

## Acceptance criteria

- [ ] Answered, with doc/changelog links and a test on the throwaway (port 7796): does Claude Code retry an HTTP MCP server that failed at startup, and one that dropped later?
- [ ] Answered the same way: can any tool, hook output, `claude mcp` command, setting or env var make a running session reconnect?
- [ ] Answered the same way: does Claude Code act on `notifications/tools/list_changed` from a connected server, so new tools appear mid-session?
- [ ] A recommendation in Notes: native reconnect, an always-up stand-in server that forwards to Studio Pro, or a single clear "reconnect now" prompt, and SPB-036's criteria updated to match.

## Notes

Options, in preference order: (1) native reconnect; (2) stand-in stdio/HTTP server in `.mcp.json` that is always up,
forwards to Studio Pro once it answers and sends list_changed (changes every project's `.mcp.json` and the preflight
hooks that check that URL); (3) keep `/mcp`, but one clear prompt at the moment Studio Pro is ready.
