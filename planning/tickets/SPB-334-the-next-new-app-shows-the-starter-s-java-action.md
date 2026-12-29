---
id: SPB-334
title: "The next new app shows the starter's Java actions made by Claude"
type: task
status: backlog
priority: P2
epic: 
estimate: 
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-334 — The next new app shows the starter's Java actions made by Claude

## Context

Split from SPB-316. Claude's Java steps were run one by one on 11.16.0, 11.17.1 and a new local app on 11.18.0, and all three actions worked. No Claude session has followed the starter from the kickoff line to the end, and not on a Team Server app. Trigger: the next real new app. Watch for the start with --restart, the run-app.ps1 route, and the two new first unit tests, none of which has run in an app.

## Acceptance criteria

- [ ] A new app set up from the kickoff line on 11.16 or later has all three Java actions made by Claude and working, with none of them on Josh's list
- [ ] The two new first unit tests ran in that app and passed

## Notes
