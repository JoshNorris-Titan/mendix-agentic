---
id: SPB-266
title: cloud-deploy — build, deploy, go back, and run pipelines
type: story
status: in-progress
priority: P2
epic: SPB-263
estimate: L
assignee: josh
labels: []
depends_on: [SPB-264, SPB-265]
requested_by: 
---

# SPB-266 — cloud-deploy — build, deploy, go back, and run pipelines

## Context

Deploying is by hand in the Portal today. This lets Josh ask for a build of a commit on an environment, and get the previous package back if it goes wrong.

## Acceptance criteria

- [ ] Builds a package from a named commit and deploys it: backup where required, transport, stop, start, then a check that the environment runs that build
- [ ] A failed start is reported with the log lines, and the previous package can be put back
- [ ] Says plainly that putting a package back doesn't undo database changes
- [ ] On a free app, building is treated as deploying
- [ ] Can start an existing Mendix pipeline and follow it to its end
- [ ] Proven on a throwaway free app and, with Josh's yes, on Titan Time Development
- [ ] Ships as a plugin release with tests against a local stand-in, a changelog entry and updated docs

## Notes

- Transporting a package doesn't activate it; the environment must be stopped and started.
- Pipelines can be run by token, not designed. Skip that part if Titan Time has none.
- From SPB-265: add the actions to `lib/portal-actions.mjs`; the backup before a Production deploy has to be part of the same `run`, so a failed backup stops it.
