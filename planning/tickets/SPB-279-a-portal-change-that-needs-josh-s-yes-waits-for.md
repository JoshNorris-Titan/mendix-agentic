---
id: SPB-279
title: "A Portal change that needs Josh's yes waits for a yes he types"
type: bug
status: done
priority: P0
epic: SPB-263
estimate: M
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-279 — A Portal change that needs Josh's yes waits for a yes he types

## Context

On 2026-12-23 a real restore on Titan Time Development started without Josh's yes. The guard answered 'ask', but Claude Code 2.1.357 ran the command four seconds later and he had pressed nothing. It was stopped during its fresh backup, so no data was touched. Six fresh sessions showed the box as they should, so the cause isn't known; the session runs inside the Workflow app, which is connected to Claude Code's permission requests. Suite 3.3.0 relies on the same box for a Production deploy.

## Acceptance criteria

- [x] A change to Production or the whole company, one that destroys data and one to people's access goes only after Josh has typed the words he was shown, in every permission mode
- [x] He is shown exactly what was planned before he types anything
- [x] A press on a box, a "go ahead", a yes to another change or in another session, and words sent by a timer, an agent or another session don't count
- [x] The yes works for that one change, once
- [x] A session started by a program can't change the Portal
- [x] Out as 3.3.1, without the unfinished backups work

## Notes

- Josh, 2026-12-23: "I didn't answer anything, build the typed yes" (to: build it into the guard and release it as 3.3.1 once it's tested?).
- Live evidence: `planning/reviews/spb-279-evidence/live.txt`.
- Not found: what let the restore through. A harmless repeat in that same session never loaded its hook, so it says nothing.
- Two fresh reviews: 5 and 6 findings, none high. Fixed with tests: a yes sent by a program, commands and MCP tools carrying the words, taking a yes back, one try per yes, ten-minute limit, the messages. Left as they are, and said in the changelog: a program written to get round it can; a "no" typed while Claude works may not take a yes back (press Esc). In VS Code a yes may arrive with the open file's name in front and then doesn't count (safe; Claude is told). The last fixes had no review of their own.
- Tests: 1,345 passed, 7 skipped, 2 failed on speed limits while the machine was busy; both passed alone. On the final code: 120/120 in the Portal, hook, settings and core tests.
- Released 2026-12-23: main, `release` and tag `mendix-agentic--v3.3.1` all at c29ff8ec.
