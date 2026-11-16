---
id: SPB-018
title: Release the access rule authoring as a suite version
type: chore
status: done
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

- [x] `plugin.json` version bumped and a `CHANGELOG.md` entry says what projects get and anything they must do.
- [x] Plugin tests pass (output saved as evidence).
- [x] `planning/research-notes.md` updated and `node planning/tools/build-research-notes.mjs` run.
- [x] The diff was reviewed by a fresh no-context reviewer and its findings handled.

## Notes
### Evidence (2026-11-16)
- plugin.json 2.4.0 -> 2.5.0; CHANGELOG 2.5.0 entry ("What a project must do: nothing"). Released as bf65c97, tag mendix-agentic--v2.5.0; main and the tag pushed to origin.
- Full plugin suite on main: 492/492 pass.
- research-notes.md bullet added; `node planning/tools/build-research-notes.mjs` regenerated research-notes.html.
- Fresh no-context review of the entry against `git diff mendix-agentic--v2.4.0`: no false claims; 4 overstatements and some omissions, all fixed in the entry before commit.
- `release` branch NOT moved: it still points at 2.3.1 (2.4.0, cut by another session today, was never moved onto it), and moving it would ship 2.4.0 too. Left for Josh.
