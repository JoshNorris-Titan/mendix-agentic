---
id: SPB-083
title: require-approval hook blocks read-only shell reads of the plan in a hands-off run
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

# SPB-083 — require-approval hook blocks read-only shell reads of the plan in a hands-off run

## Context

From SPB-076 (2026-12-09): in run AOX-1176 the hook blocked sed -n '1,200p' work/plans/AOX-1176.md and a cat chained with other commands (planning/reviews/spb-076-evidence/phase-C-tool-calls.txt:22,48); the session fell back to Read. A plain read of the plan shouldn't need approval. Compare SPB-059.

## Acceptance criteria

- [ ] 

## Notes
