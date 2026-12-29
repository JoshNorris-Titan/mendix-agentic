---
id: SPB-305
title: Loose ends of committing over the connection and through the Commit window
type: bug
status: done
priority: P2
epic: 
estimate: M
assignee: josh
labels: [versions]
depends_on: []
requested_by: 
---

# SPB-305 — Loose ends of committing over the connection and through the Commit window

## Context

Found while proving the versions (SPB-294, SPB-300, SPB-301): when a direct vc_commit runs out of time, nothing looks in git whether it landed; a direct vc_commit held by the unsaved-documents question is only described in the docs; vc.mjs doesn't answer the box "could not be sent to the remote repository"; sp-commit.ps1 leaves the ignore lines Studio Pro adds to .gitignore when a commit is refused, and a commit through that window takes them along.

## Acceptance criteria

- [x] After a vc_commit that ran out of time, the answer says whether the commit exists and is on the server
- [x] The unsaved question and the "could not be sent" box are each recognised, named and left closed
- [x] Ignore lines Studio Pro added by itself don't stay behind after a refused commit

## Notes
- **2026-12-28: released in 3.7.0 (0996f261).** Reviewed by fresh reviewers, findings fixed. Evidence in `planning/reviews/spb-305-evidence/` unless another place is named.
  - #1: `checkAfter` says from git whether the commit exists and is on the server, also under a broken or unknown answer (`vc-answer.test.mjs`, `direct-vc.test.mjs`; the second reviewer's probe rerun on the merged code).
  - #2: both boxes named and closed, live on 11.12.8, 11.15.0, 11.17.0 and 11.17.1 (`*-faulty2.txt`). "Left closed" is read as: none stays open.
  - #3: ignore lines are removed once no commit can be coming; otherwise they stay and that is said (`ignore-lines.test.mjs`).
