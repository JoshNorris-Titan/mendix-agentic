---
id: SPB-247
title: "version-control pull hangs and leaves Studio Pro's Warning open when there are uncommitted changes"
type: bug
status: ready
priority: P2
epic: SPB-097
estimate: S
assignee: josh
labels: [suite, git]
depends_on: []
requested_by: 
---

# SPB-247 — version-control pull hangs and leaves Studio Pro's Warning open when there are uncommitted changes

## Context

Found proving SPB-245, 2026-11-06, on the spb-240-proof copy. vc.mjs pull refuses uncommitted changes only when both sides have commits. A plain pull with an uncommitted file makes Studio Pro show a Warning ('We were unable to complete the pull because you have uncommitted changes. Please commit first before attempting to pull again.'); vc.mjs doesn't recognise it, fails after 180 s with 'no result from the pull', and leaves the Warning open, so the next pull finds Version Control > Pull disabled. Fix: refuse any pull with uncommitted changes before pressing Pull, and/or recognise and close that Warning. Evidence: planning/reviews/spb-245-evidence/proof.txt.

## Acceptance criteria

- [ ] 

## Notes
