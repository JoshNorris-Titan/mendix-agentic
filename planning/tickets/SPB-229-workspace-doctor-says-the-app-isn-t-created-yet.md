---
id: SPB-229
title: "Workspace doctor says the app isn't created yet when a new-app workspace waits for its checkout"
type: story
status: in-progress
priority: P3
epic: 
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-229 — Workspace doctor says the app isn't created yet when a new-app workspace waits for its checkout

## Context

From SPB-221 (2026-12-18). Hubspot POC on the laptop: the starter stopped at step 1 (work/setup.md 'waiting for the checkout'), mendix-project.json has checkout 'main' and mpr '', and there is no main folder. The doctor warns 'main checkout folder is missing', which is true but doesn't say the app was never created. Recognise mpr '' plus no checkout folder and say 'app not created yet; finish the starter (step 2)'.

## Acceptance criteria

- [ ] 

## Notes
