---
id: SPB-315
title: save-app.ps1 names the document Studio Pro still counts as unsaved
type: task
status: done
priority: P2
epic: 
estimate: 
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-315 — save-app.ps1 names the document Studio Pro still counts as unsaved

## Context

Split from SPB-301. When Studio Pro still counts an open document as unsaved with Save All greyed out, plain `save-app.ps1` says "Save All has nothing it can save" and that an open document may still count as unsaved. It doesn't name it. Only `save-app.ps1 -ForCommit` names and clears it, and the refusals that say UNSAVED give that command. No change is lost: it is on disk within a second.

## Acceptance criteria

- [x] Plain `save-app.ps1` names the document, or says that it can't tell which, and gives the `-ForCommit` command

## Notes
- **2026-12-28: released in 3.7.0 (0996f261).** Reviewed by fresh reviewers, findings fixed. Evidence in `planning/reviews/spb-315-evidence/` unless another place is named.
  - #1: live on 11.17.0: it names the document, or says it can't tell, and gives the `-ForCommit` command (`live-save-11.17.0.txt`).
