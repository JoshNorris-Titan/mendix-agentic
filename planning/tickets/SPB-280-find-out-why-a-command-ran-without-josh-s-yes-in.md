---
id: SPB-280
title: "Find out why a command ran without Josh's yes in the permission box"
type: spike
status: done
priority: P1
epic: SPB-263
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-280 — Find out why a command ran without Josh's yes in the permission box

## Context

On 2026-12-23 a hook answered 'ask' for a restore and Claude Code 2.1.357 ran it four seconds later; Josh had pressed nothing (SPB-279). Other guards in the suite still answer 'ask' (git, model writes), so the same fault could let those through. Suspects: the Workflow app's PermissionRequest hook in every session, something pressing keys in the session (its mode changed twice and an allow rule for cd was saved in the same minutes), or a fault in Claude Code. Six fresh sessions showed the box as they should.

## Acceptance criteria

- [x] It is known, as far as the logs on this machine go, how the question was answered
- [x] What the logs can't show is said, and every guard that still relies on such a question has a ticket

## Notes

**Finding (2026-12-23, read-only investigation in a subagent; the timing checked again from the session's own log)**
- The guard answered "ask" at 17:26:58.003 UTC and the command started at 17:27:01.838, 3.8 seconds later (session log).
- Claude Code recorded the question as accepted by the user, once. The Workflow app recorded input for that session at 17:27:01.833, 5 ms before the start (the investigation's report).
- So the question was shown and was answered by input that came through the Workflow app. Whether it was a key or a click, and whose, isn't recorded, and it wasn't reproduced. Josh says he pressed nothing.
- Ruled out by the investigation: the Workflow app's own hook answer, the auto mode classifier, the `Bash(cd *)` rule, and the command running in the background.
- The Portal no longer relies on such a question (3.3.1). Guards that still do: SPB-281, SPB-282, SPB-284; SPB-283 tests accepted suggestions.
- For the Workflow app's own repository, not this one: a click that enters a pane shouldn't answer a question in it, and the kind of input should be logged. Told to Josh in the end report.
