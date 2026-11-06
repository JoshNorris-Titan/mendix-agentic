---
id: SPB-162
title: "scaffold-model-structure check 3 uses an argument 11.12.6's error check doesn't take"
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

# SPB-162 — scaffold-model-structure check 3 uses an argument 11.12.6's error check doesn't take

## Context

Found on SPB-114 (2026-11-04). The starter's scaffold-model-structure check 3 says to run ped_check_errors with filters.documentNamePrefix. 11.12.x's ped_check_errors takes documents: [{documentType, documentName}] instead (tested-limits.md), so a session on 11.12.6 has to improvise. The check needs both shapes, by version.

## Acceptance criteria

- [ ] 

## Notes
