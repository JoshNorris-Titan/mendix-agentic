---
id: SPB-006
title: "Share the hands-off run's scripts with the other skills"
type: chore
status: ready
priority: P2
epic: 
estimate: 
assignee: josh
labels: [suite, cut-review]
depends_on: []
requested_by: 
---

# SPB-006 — Share the hands-off run's scripts with the other skills

## Context

autonomous/scripts (~4,200 lines) duplicates open-studio-pro, mendix-nanoflows and version-control scripts. From the 2026-11-16 cut review; Josh approved going ahead with all of it.

## Acceptance criteria

- [ ] Duplicated scripts replaced by calls to the shared ones (or moved to lib/)
- [ ] Plugin tests pass
- [ ] Proof run on the throwaway app recorded in Notes, or listed as pending for Josh
- [ ] Diff reviewed by a fresh no-context subagent

## Notes
