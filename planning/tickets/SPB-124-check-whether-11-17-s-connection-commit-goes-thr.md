---
id: SPB-124
title: "Check whether 11.17's connection commit goes through over model errors"
type: spike
status: cancelled
priority: P3
epic: 
estimate: 
assignee: josh
labels: [suite, 11.17]
depends_on: []
requested_by: 
---

# SPB-124 — Check whether 11.17's connection commit goes through over model errors

## Context

From SPB-050 (2.27.0): on 11.12 and 11.15 Studio Pro's Commit window asks 'The project contains errors', now answered No. 11.17's connection commit (vc_commit) doesn't use that window, and whether it commits an app with errors hasn't been checked. If it does, the suite should refuse before calling it, as it does elsewhere.

## Acceptance criteria

- [ ] On an 11.17 proof copy with a deliberate error, what vc_commit does is recorded in Notes
- [ ] If it commits over errors, the suite refuses first (ticket or change), with the same 'ERRORS' wording

## Notes

Cancelled 2026-12-17: Josh dropped the experiment tickets. The question here was not answered.
