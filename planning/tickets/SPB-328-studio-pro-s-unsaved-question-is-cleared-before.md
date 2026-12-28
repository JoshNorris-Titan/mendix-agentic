---
id: SPB-328
title: "Studio Pro's unsaved question is cleared before a commit instead of after a timeout"
type: task
status: in-progress
priority: P3
epic: 
estimate: 
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-328 — Studio Pro's unsaved question is cleared before a commit instead of after a timeout

## Context

Found by SPB-300. After a microflow was changed through the model service, a commit over the connection often waits its full 30 s on Studio Pro's unsaved-changes question first. The guard could run `save-app.ps1 -ForCommit` before the commit.

## Acceptance criteria

- [ ] A commit right after such a change doesn't time out on 11.15.0 and 11.17.0
- [ ] Work a person has open and unsaved is never saved without saying so

## Notes
