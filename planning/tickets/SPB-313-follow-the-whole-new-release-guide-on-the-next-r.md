---
id: SPB-313
title: Follow the whole new-release guide on the next real Studio Pro release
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

# SPB-313 — Follow the whole new-release guide on the next real Studio Pro release

## Context

Split from SPB-262. The guide (`planning/new-studio-pro-release.md`) was followed on 11.17.1 with its row taken out, which was already installed and released. So the silent install, adding the version to the scripts, tests and docs for the first time, and the release step were never followed as written. Trigger: Mendix releases a Studio Pro newer than 11.18.0 (`new-releases.mjs` and the `now` skill say so).

## Acceptance criteria

- [ ] The guide was followed from step 0 to the release on a version that wasn't installed or in the table before
- [ ] Every step that was wrong or missing is corrected in the guide

## Notes
