---
id: SPB-132
title: "open-studio-pro's version check is only a warning on Node 22.5 to 22.12"
type: bug
status: in-progress
priority: P3
epic: SPB-097
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-132 — open-studio-pro's version check is only a warning on Node 22.5 to 22.12

## Context

Found by SPB-112's fresh-context review (2026-11-03). launch.mjs reads the .mpr's _MetaData._ProductVersion through node:sqlite, which needs --experimental-sqlite on Node 22.5-22.12; there mprSavedBy returns null and the refusal of a model saved by another version turns into a warning that doesn't name the cause. This machine runs 22.22.3. Fix: name Node as the cause, or retry with the flag.

## Acceptance criteria

- [ ] 

## Notes
