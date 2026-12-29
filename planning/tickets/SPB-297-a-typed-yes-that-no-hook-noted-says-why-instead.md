---
id: SPB-297
title: A typed yes that no hook noted says why instead of asking again
type: bug
status: cancelled
priority: P2
epic: 
estimate: 
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-297 — A typed yes that no hook noted says why instead of asking again

## Context

2026-12-24 02:37 UTC, restore trial of SPB-267. Josh typed the right words, Claude Code recorded the message as typed, and the guard only asked for them again. The session (2.1.355, open since 12-22 noon) ran guard-portal.mjs but never portal-yes.mjs, the UserPromptSubmit hook, which was added to its settings later; a fresh session in the same folder ran it. The same can happen in a project when the suite is updated in an open session. When no yes is noted but the session's record holds a typed message with the words after the change was shown, the guard should say that the hook isn't running here and that the session has to be closed and resumed. It must never count that message as the yes.

## Acceptance criteria

- [ ] 

## Notes

**Cancelled 2026-12-29.** SPB-298 (3.9.0) took the typed codes and the hook that noted them (`portal-yes.mjs`) away, so this can no longer happen.
