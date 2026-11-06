---
id: SPB-161
title: 11.12.6 writes are reported as unsaved though they are on disk
type: bug
status: in-progress
priority: P3
epic: SPB-097
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: SPB-114 run
---

# SPB-161 — 11.12.6 writes are reported as unsaved though they are on disk

## Context

Found on SPB-114 (2026-11-04). On a fresh 11.12.6 app, after ped_create_module the suite's after-tool hook said 'Written since Josh's last save (live in Studio Pro, not on disk)', and a session told Josh to press Ctrl+S. But tested-limits.md says writes save themselves on 11.12.6, and the constant written over the connection was found in mprcontents/ straight away. The message (hooks/after-tool.mjs:88) is wrong on versions where writes save themselves, and it sends Josh on needless saves.

## Acceptance criteria

- [ ] 

## Notes
