---
id: SPB-305
title: Loose ends of committing over the connection and through the Commit window
type: bug
status: in-progress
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

- [ ] After a vc_commit that ran out of time, the answer says whether the commit exists and is on the server
- [ ] The unsaved question and the "could not be sent" box are each recognised, named and left closed
- [ ] Ignore lines Studio Pro added by itself don't stay behind after a refused commit

## Notes
