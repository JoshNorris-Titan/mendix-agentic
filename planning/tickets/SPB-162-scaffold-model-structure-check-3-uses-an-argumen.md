---
id: SPB-162
title: "scaffold-model-structure check 3 uses an argument 11.12.6's error check doesn't take"
type: bug
status: in-review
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

- [x] scaffold-model-structure check 3 and scaffold-core-module check 1 give both argument shapes: filters.documentNamePrefix on 11.15, documents:[{documentType, documentName}] on 11.12.x
- [x] Every starter whole-app error check names its documents on 11.12.x (method in new-mendix-project/reference/manual-steps.md)
- [x] An empty documents list never clears the suite's error gate
- [x] Live probes on 11.12.6 recorded

## Notes

Evidence 2026-11-05: merged (15efce0, 208cd2d, 28d2d45, review fix 1d109ba). Live 11.12.6 probes: filters and {} are input errors; documents list answers; documents:[] answers 'No errors found.' but checks nothing (planning/reviews/spb-162-evidence/live-11.12.6.txt). after-tool.mjs now clears only listed names (test). tested-limits.md and research-notes updated. Fresh-context review found the whole-app checks still unfixed; fixed. Not proven live: 11.12.6 accepting every document type in the batch method - filed as follow-up.
