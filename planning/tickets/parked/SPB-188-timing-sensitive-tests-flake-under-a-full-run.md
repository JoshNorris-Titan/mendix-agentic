---
id: SPB-188
title: Timing-sensitive tests flake under a full run
type: bug
status: backlog
priority: P3
epic: SPB-097
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-188 — Timing-sensitive tests flake under a full run

## Context

Found 2026-11-05: suite test/phase-exit.test.mjs 'a phase whose session leaves a child ... moves on within seconds' took 24.9s in a full run (passes alone); mirror test/suite/P3/pull-offline.test.ts exceeded its 20s timeout at 22s in Ameristar's nightly (passes alone in 15s). Make the limits load-tolerant or measure differently.

## Acceptance criteria

- [ ] 

## Notes

Also (2026-11-05, SPB-151 run): phase-exit.test.mjs 'a session that stays alive after its result' flaked in a full run, passed alone.
