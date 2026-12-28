---
id: SPB-316
title: The starter lets Claude make its three Java actions from 11.16
type: task
status: in-progress
priority: P2
epic: 
estimate: 
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-316 — The starter lets Claude make its three Java actions from 11.16

## Context

Found by SPB-308. The starter still asks Josh to make the Java actions in steps A4 to A6 on every version. Claude did all three alone on 11.16.1, 11.17.0 and 11.18.0 (tested-limits.md, The starter's Java steps); 11.16.0 and 11.17.1 weren't run. `plugins/mendix-starter/skills/new-mendix-project/reference/manual-steps.md:36` says the connection refuses Java actions, with no version. The app has to be started once before the `.java` files exist.

## Acceptance criteria

- [ ] On a version where it works, the starter has Claude make, code and compile the three actions, and doesn't ask Josh
- [ ] On older versions the steps for Josh are unchanged
- [ ] A new app made with the starter on 11.17 or later has all three working

## Notes
