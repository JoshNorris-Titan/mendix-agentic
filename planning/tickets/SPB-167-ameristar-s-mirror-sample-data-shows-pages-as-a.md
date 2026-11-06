---
id: SPB-167
title: "Ameristar's mirror sample data shows pages as a role the app doesn't have"
type: task
status: in-progress
priority: P3
epic: SPB-097
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-167 — Ameristar's mirror sample data shows pages as a role the app doesn't have

## Context

Found by SPB-104 (2026-11-04) on the Ameristar proof copy. Its mirror's fixtures/data/sample.json sets defaultRole RoleA (top level and on several pages), but the app's roles are Administrator, ConfigurationAdmin, Operations and Anonymous, so pages render with an unresolved role marker and the reference picture set can't be started (npm run diff -- --update-reference refuses). Main.AIExtraction_Review_Dashboard also has lstFields with a list source the mirror can't resolve. Josh chose at SPB-104's evidence (2026-11-04) to put this with Ameristar's move; that move (SPB-102, SPB-140) is already done, so it is its own ticket. Fix the sample data in Ameristar's real mirror (a project file), then start its set. The suite side, a set that leaves such pages out, is SPB-165.

## Acceptance criteria

- [ ] 

## Notes
