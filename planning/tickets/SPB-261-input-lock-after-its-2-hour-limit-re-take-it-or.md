---
id: SPB-261
title: Input lock after its 2-hour limit — re-take it or say the limit passed
type: bug
status: ready
priority: P3
epic: SPB-097
estimate: S
assignee: josh
labels: [suite, ui]
depends_on: []
requested_by: 
---

# SPB-261 — Input lock after its 2-hour limit — re-take it or say the limit passed

## Context

Found by the no-context review of the mendix-agentic **1.25.0** release (2026-11-07, SPB-255's input lock).
`skills/autonomous/scripts/input-lock.ps1:162-172`: the lock is taken with a 2-hour job limit (`-MaxSeconds 7200`).
Once that limit has passed, `Assert-UiInputLock` sees the global still marked held and keeps the mutex without re-taking
it, but `Assert-InputLock` (called by `Assert-Front`) then refuses — with a message that reads as if something else is
wrong, not that this script's own 2-hour limit ran out. A long Studio Pro step stops with a confusing error.

## Acceptance criteria

- [ ] After the limit passes, either the lock is re-taken (released and taken again, refused cleanly if another agent
      got it), or the refusal says plainly that this script's input-lock time limit (2 h) has passed.
- [ ] A test with a short limit shows the chosen behaviour (re-take or the clear "limit passed" message).
- [ ] studio-agentic's original kept in step (twin filed or change ported).
- [ ] Ships in a mendix-agentic release with a CHANGELOG entry; `node --test` passes.

## Notes

Source: no-context review of the 1.25.0 release, 2026-11-07. Related: SPB-255, SPB-259, SPB-260.
