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

- [x] Gate 1 approved with Josh's answers: every new session in a Mendix project, a per-project switch to turn it off; hold startup if a test shows it works, otherwise open in the background and ask once to reconnect; something in the way is told, and the session carries on without the app.
- [x] Tested whether holding startup gets the session connected: it doesn't (stand-in server, `-p`), so the background route is used.
- [ ] A new session on the throwaway with Studio Pro closed opens the app on its port, and the session is woken to tell Josh to reconnect.
- [x] An app already answering, a resumed session, or a project with `launch.onSessionStart: false` gets nothing.
- [x] Something in the way (the throwaway at 1.1 GB free memory) is reported, and nothing is closed or started.
- [x] Suite release 1.24.0: version, CHANGELOG, README setting row, open-studio-pro skill, research notes; plugin tests green.
- [ ] Reviewed by a fresh reviewer with no context; findings handled.
- [ ] Evidence page approved by Josh.

## Notes

- Gate 1: planning/reviews/spb-250-gate-1.html. Answers 2026-11-07: all recommended.
- Holding startup: a SessionStart hook that waited 30 s until a stand-in HTTP MCP server answered still left a `-p` session with NO-TOOL; the same server already up answered `pong` (control). Docs: a refused HTTP server is retried up to 3 times at startup then marked failed; only /mcp reconnects.
- asyncRewake on SessionStart works: a stream-json session kept open answered a rewake marker 25 s in with no user message.
- Refusal case: hook on the throwaway printed "only 1.1 GB of memory is free and a launch needs 1.5 GB"; no lock, nothing started. Resume: silent. Waiter with no launch: exit 0 after 20 s.
- Plugin tests: 411/411 pass (9 new in test/open-on-start.test.mjs).
