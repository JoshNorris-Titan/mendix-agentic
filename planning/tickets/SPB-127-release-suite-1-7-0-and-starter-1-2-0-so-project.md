---
id: SPB-127
title: Release suite 1.9.0 and starter 1.2.0 so projects can load them
type: chore
status: in-progress
priority: P1
epic: SPB-097
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-127 — Release suite 1.9.0 and starter 1.2.0 so projects can load them

## Context

Found closing SPB-111 (2026-11-03). The release branch and the last tags are mendix-agentic 1.4.0 and mendix-starter 1.0.2. Suite 1.5.0, 1.6.0 and 1.7.0 (SPB-109, SPB-110, SPB-111) and starter 1.0.3 to 1.2.0 are built on main but untagged, so no project can load them, and SPB-102 needs 1.7.0: Brookfield's and Ameristar's instruction files can only be cut back once they load a suite that gives the core at session start. Pushing tags and moving release is outward-facing, so Josh says go first. Procedure: suite README, Releasing.

## Acceptance criteria

- [ ] Josh has said go to publishing these versions
- [ ] Tests pass on the commit being released (`node --test plugins/mendix-agentic/test/*.test.mjs`)
- [ ] `mendix-agentic--v1.9.0` and `mendix-starter--v1.2.0` are tagged, `release` points at that commit, and the tags are pushed last (suite README, Releasing)
- [ ] A fresh install from `JoshNorris-Titan/mendix-agentic#release` in a scratch workspace reports suite 1.9.0, and its session start prints the core

## Notes

SPB-112 close-out (2026-11-03): the suite is now 1.8.0 (the drifted copies merged; CHANGELOG entry written, not tagged). Release 1.8.0 in place of 1.7.0; the starter's `^1.7.0` dependency already accepts it.

SPB-113 (2026-11-03): the suite is now 1.8.1 (a phase ends when its session exits). Release 1.8.1 in place of 1.8.0.

SPB-126 (2026-11-04): the suite is now 1.9.0 (both mirrors' engine changes merged, `seedIfMissing`). Release 1.9.0 in place of 1.8.1.
