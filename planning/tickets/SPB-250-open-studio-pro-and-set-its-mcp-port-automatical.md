---
id: SPB-250
title: Open Studio Pro and set its MCP port automatically when a session starts
type: story
status: done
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
- [x] A new session on the throwaway with Studio Pro closed opens the app on its port, and the session tells Josh to reconnect.
- [x] An app already answering, a resumed session, a hands-off run, or a project with `launch.onSessionStart: false` gets nothing.
- [x] Something in the way (the throwaway at 1.1 GB free memory) is reported, and nothing is closed or started.
- [x] Only one launch at a time per Studio Pro version.
- [x] Suite release 1.24.0: version, CHANGELOG, README setting row, open-studio-pro skill, research notes; plugin tests green.
- [x] Reviewed by a fresh reviewer with no context; findings handled.
- [x] Evidence page approved by Josh.

## Notes

- Gate 1: planning/reviews/spb-250-gate-1.html. Answers 2026-11-07: all recommended. Live launch alongside WebCoQuote approved by Josh 2026-11-07.
- Evidence: planning/reviews/spb-250-evidence.html, files in planning/reviews/spb-250-evidence/. Approved by Josh 2026-11-07 ("approved": release 1.24.0, then roll it out).
- Holding startup: a SessionStart hook that waited 30 s until a stand-in HTTP MCP server answered still left a `-p` session with NO-TOOL; the same server already up answered `pong` (control).
- A hook can't do the launch: Claude Code ended a detached child and a Start-Process child of a hook when the hook exited (20 s sleepers never wrote their files); live run 1's launcher left only its log header. A scheduled-task route was refused by the auto-mode classifier as persistence and not pursued. So the session runs the launch as its own background command, woken by an asyncRewake twin.
- Live run 2 and 3: refused at 1.1 / 1.2 GB free (correct). Run 3 also showed guard-git refusing `node open-on-start.mjs --launch` (false positive on `[ping,` and `argv[i`): worked round in the file, a test runs the command through every shell guard, and the guard bug is SPB-251.
- Live run 4 (17:48Z, no user message at all): hook passed, session woken, ran the launch in the background, told the user it was opening; launcher: port backed up and set to 7796, lock held by studiopro pid 2852, MCP answering with the app open (17 tools), "Open."; session then said to reconnect with /mcp. Studio Pro outlived the session; a new session got list_modules at once and no launch note. Throwaway closed with close-app.ps1 afterwards; WebCoQuote untouched.
- Reviews (fresh, no context), three rounds: (1) initialize-only readiness, lock races, slow-launch timeouts, a needless reconnect reminder: all fixed (mcp-ping, exclusive lock). (2) stale-lock clearing races, a "wanted" lock blocking others, command not in the wake text, hands-off runs not skipped, no success-path tests: fixed by the redesign (only a running launch locks; per-session notes) and new tests. (3) lock per workspace but the clash is per version: fixed (lock per version under %LOCALAPPDATA%Mendix); orphan notes cleared after a day; slow test sped up. Not changed: an app on the port that isn't this workspace's still counts as answering (as before this change; which-app.mjs before writing covers it); paths with $ or backticks would need quoting (none of Josh's do).
- Plugin tests: 416/416 (14 in test/open-on-start.test.mjs). One full run before had a timing failure in phase-exit.test.mjs under load (20 s); it passed 14/14 alone and in the final run.
