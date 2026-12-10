---
id: SPB-076
title: Hands-off runs on Studio Pro 11.17 — prove the autonomous loop end to end
type: story
status: in-progress
priority: P2
epic: SPB-066
estimate: M
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-076 — Hands-off runs on Studio Pro 11.17 — prove the autonomous loop end to end

## Context

11.17 support (SPB-066) ships for interactive sessions. Hands-off runs (the autonomous skill: commit.mjs, open-app, the review port, error gate, app run) have code paths for 11.17 but no end-to-end run, so they stay behind --unproven. Until this is done, a project on 11.17 runs tickets interactively.

## Acceptance criteria

- [ ] A hands-off run (`run.mjs <ticket> --unproven`) on an 11.17 proof copy goes from plan to a pushed ticket branch with no Josh step: Studio Pro opened by the suite, model writes as scripts, error gate, app run, `commit.mjs` committing and pushing through the connection
- [ ] Anything the run trips on is fixed or ticketed
- [ ] 11.17.0 is added to `PROVEN_VERSIONS` (config.mjs) in a release, so `--unproven` is no longer needed

## Notes
