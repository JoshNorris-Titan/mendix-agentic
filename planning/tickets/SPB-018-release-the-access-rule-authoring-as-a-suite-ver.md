---
id: SPB-018
title: Release the access rule authoring as a suite version
type: chore
status: in-progress
priority: P1
epic: 
estimate: S
assignee: josh
labels: [release]
depends_on: [SPB-017]
requested_by: 
---

# SPB-018 — Release the access rule authoring as a suite version

## Context

A suite change ships as a plugin release so every project picks it up.

## Acceptance criteria

- [ ] `plugin.json` version bumped and a `CHANGELOG.md` entry says what projects get and anything they must do.
- [ ] Plugin tests pass (output saved as evidence).
- [ ] `planning/research-notes.md` updated and `node planning/tools/build-research-notes.mjs` run.
- [ ] The diff was reviewed by a fresh no-context reviewer and its findings handled.

## Notes
