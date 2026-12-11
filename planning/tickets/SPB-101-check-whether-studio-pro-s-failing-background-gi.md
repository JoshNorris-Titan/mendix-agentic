---
id: SPB-101
title: "Check whether Studio Pro's failing background git fetch causes the module hang"
type: spike
status: in-progress
priority: P3
epic: 
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-101 — Check whether Studio Pro's failing background git fetch causes the module hang

## Context

Open lead from SPB-042 (2026-12-10): both stalls came near Studio Pro's failing automatic git fetch (exit 128 about every 3 minutes, as SPB-101 measured from Studio Pro's git log; the throwaway's bare remote has no refs/notes/mx_metadata): one ~2 min after the 00:19:31 fetch, one 16 s after the 00:36:48 one. Push mx_metadata notes to spb-throwaway-remote.git and re-run repro-module-hang.mjs burst rounds.

## Acceptance criteria

- [ ] 

## Notes
