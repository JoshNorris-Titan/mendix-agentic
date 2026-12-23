---
id: SPB-268
title: cloud-environment — settings, start and stop, scaling and webhooks
type: story
status: in-progress
priority: P2
epic: SPB-263
estimate: M
assignee: josh
labels: []
depends_on: [SPB-265]
requested_by: 
---

# SPB-268 — cloud-environment — settings, start and stop, scaling and webhooks

## Context

Constants, scheduled events and runtime settings are changed by hand in the Portal, and the project's environment register then has to be updated to match.

## Acceptance criteria

- [ ] Changes constants, scheduled events and runtime settings, showing old and new values with secrets masked
- [ ] Says that a settings change needs a restart, and doesn't restart unasked
- [ ] Starts, stops, scales and tags an environment, and manages webhooks
- [ ] A change to one setting leaves the others as they were, checked by reading back
- [ ] The environment register matches afterwards
- [ ] Proven on Titan Time Development
- [ ] Ships as a plugin release with tests against a local stand-in, a changelog entry and updated docs

## Notes

- Unknown: whether Mendix accepts only the changed settings or needs the whole set. Test it first.
- Environment variables can't be set by token.
- From SPB-265: a plan is kept on disk and its text is shown, so a secret value must be given by file, shown as hidden and compared by fingerprint, never stored in the plan.
