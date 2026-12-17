---
id: SPB-079
title: Commit and push through the connection on 11.15, with the sign-in box answered once
type: spike
status: cancelled
priority: P3
epic: 
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-079 — Commit and push through the connection on 11.15, with the sign-in box answered once

## Context

From SPB-074 (2026-12-09): the sign-in box looks like a once-per-Windows-user prompt, not an 11.15 limit. Retry vc_commit/vc_push on an 11.15 proof copy with the box answered once; if it holds, 11.15 can drop the Commit window. Not done in SPB-074 because the real Ameristar checkout was open in 11.15 on studio-box. Trigger: no 11.15 Studio Pro in use, or an 11.15 project wants window-free commits.

## Acceptance criteria

- [ ] 

## Notes

Cancelled 2026-12-17: Josh dropped the experiment tickets. The question here was not answered.
