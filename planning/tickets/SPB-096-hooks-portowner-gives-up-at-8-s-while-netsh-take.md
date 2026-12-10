---
id: SPB-096
title: "Hooks' portOwner gives up at 8 s while netsh takes about 25 s on studio-box"
type: bug
status: in-progress
priority: P3
epic: 
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-096 — Hooks' portOwner gives up at 8 s while netsh takes about 25 s on studio-box

## Context

From SPB-049 (2026-12-10): which-app.mjs now allows 60 s and the launchers read the listener table up to 3 times, but the hooks' portOwner still times out at 8 s, so on studio-box it reports 'unknown'. Use the same slow limit (NETSH_SLOW_MS) where a hook can afford it.

## Acceptance criteria

- [ ] 

## Notes
