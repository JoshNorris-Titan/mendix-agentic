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

### Findings so far (2026-11-17, Claude Code 2.1.326)

- **Docs** (code.claude.com/docs/en/mcp.md, "Automatic reconnection" and "Dynamic tool updates"): an HTTP server's first
  connection is retried 3 times on connection-refused; a dropped one 5 times with backoff, then marked failed. No tool,
  hook output, `claude mcp` command, setting or env var reconnects a server; the only documented ways are the user's
  `/mcp` and `/mcp reconnect all` (2.1.284+). `tools/list_changed` is honoured (interactive refetches; `-p` refreshes
  tools), with open issue reports of regressions, including the deferred ToolSearch index not refreshing.
- **Tested headless (`claude -p`), fake HTTP MCP server on a dead port that came up 15 s and 120 s after start**: both
  times the session reached the tool with no `/mcp`. The server log shows the connection happened only when the
  session searched for the tool (ToolSearch), about 3 min after start, so a failed server is retried on use.
- **Tested headless, fake stdio server that added its tool after 15 s and sent `list_changed`**: the tool appeared and worked.
- **Not yet proven: a real interactive session.** Test windows started with `claude` in PowerShell go through the
  claude-account wrapper, which ran them as print mode (transcript entrypoint `sdk-cli`), and two at once hit a
  file lock. Calling `claude.exe` directly started an interactive session in a window that couldn't be watched or read
  from here. Scripts: scratchpad `spb035/` (http-server.mjs, stdio-server.mjs).
