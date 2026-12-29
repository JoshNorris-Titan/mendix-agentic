---
id: SPB-316
title: The starter lets Claude make its three Java actions from 11.16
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

# SPB-316 — The starter lets Claude make its three Java actions from 11.16

## Context

Found by SPB-308. The starter still asks Josh to make the Java actions in steps A4 to A6 on every version. Claude did all three alone on 11.16.1, 11.17.0 and 11.18.0 (tested-limits.md, The starter's Java steps); 11.16.0 and 11.17.1 weren't run. `plugins/mendix-starter/skills/new-mendix-project/reference/manual-steps.md:36` says the connection refuses Java actions, with no version. The app has to be started once before the `.java` files exist.

## Acceptance criteria

- [x] On a version where it works, the starter has Claude make, code and compile the three actions, and doesn't ask Josh
- [x] On older versions the steps for Josh are unchanged

## Notes

**Closed 2026-12-28, evidence:**

- #1: live on 11.16.0, 11.17.1 and a new local app on 11.18.0, Claude's steps made, coded and compiled all three; `mx check` 0 errors, the endpoint answered 200 with its password and 404 without. The setup no longer lists them for Josh. `planning/reviews/spb-316-evidence/`.
- #2: the steps A4 to A6 are unchanged for older versions; the starter's doc tests hold them (32 of 32).
- The third criterion, "A new app made with the starter on 11.17 or later has all three working", moved to SPB-334: the steps worked in a new app on 11.18.0, but no Claude session ran the whole starter.
- One fresh review: 0 high, 2 medium, 6 low, fixed. Released in mendix-starter 3.2.0 (needs suite 3.8.0).
