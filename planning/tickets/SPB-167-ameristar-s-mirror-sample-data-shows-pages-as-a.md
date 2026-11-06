---
id: SPB-167
title: "Ameristar's mirror sample data shows pages as a role the app doesn't have"
type: task
status: done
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

- [x] Pages show as the app's real roles (sample data defaultRole and users map)
- [x] The lists over an association resolve (engine fix), so the app-owned pin file and DIVERGENCES D2 go
- [x] The reference set is started

## Notes

Done 2026-11-05: with suite engine 1.18.0 (caption fallback + association lists), Ameristar's mirror upgraded (64914a0); zz-association-lists.json deleted and D2 removed - the 9 pages diff SAME (0 pixels) without the pins and shoot with no unresolved markers; `npm run diff -- --update-reference` exit 0: 42 pages, each shot twice byte-identical; npm run check PENDING, 1005 tests passing. Commit 56f3c84 pushed. Picture list: planning/reviews/spb-167-evidence/rollout-1.18.0.txt. Caveat: shot with an uncompiled SCSS edit in the app; re-run --update-reference if that edit changes.
