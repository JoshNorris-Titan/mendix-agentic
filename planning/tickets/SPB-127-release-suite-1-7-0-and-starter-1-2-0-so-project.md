---
id: SPB-127
title: Release suite 1.9.0 and starter 1.2.0 so projects can load them
type: chore
status: done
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

- [x] Josh has said go to publishing these versions
- [x] Tests pass on the commit being released (`node --test plugins/mendix-agentic/test/*.test.mjs`)
- [x] `mendix-agentic--v1.9.0` and `mendix-starter--v1.2.0` are tagged, `release` points at that commit, and the tags are pushed last (suite README, Releasing)
- [x] A fresh install from `JoshNorris-Titan/mendix-agentic#release` in a scratch workspace reports suite 1.9.0, and its session start prints the core

## Notes

SPB-112 close-out (2026-11-03): the suite is now 1.8.0 (the drifted copies merged; CHANGELOG entry written, not tagged). Release 1.8.0 in place of 1.7.0; the starter's `^1.7.0` dependency already accepts it.

SPB-113 (2026-11-03): the suite is now 1.8.1 (a phase ends when its session exits). Release 1.8.1 in place of 1.8.0.

SPB-126 (2026-11-04): the suite is now 1.9.0 (both mirrors' engine changes merged, `seedIfMissing`). Release 1.9.0 in place of 1.8.1.

Evidence (2026-11-04), page `planning/reviews/spb-127-evidence.html`:
- Go: Josh, Gate 1 (`spb-127-gate-1.html`): "go, publish both, throwaway setup".
- Tests: `node --test plugins/mendix-agentic/test/*.test.mjs` 192 pass, 0 fail (`spb-127-evidence/suite-tests.txt`); plugins/ unchanged between that run and the tagged commit ae29d99. The starter has no tests.
- Release: both tags annotated on ae29d99; `release` moved 66f3c31..ae29d99, then the tags pushed (`spb-127-evidence/release-and-install.txt`, from `git ls-remote`).
- Fresh install: throwaway `CLAUDE_CONFIG_DIR` and scratch workspace under %TEMP%\claude\spb127; `marketplace add JoshNorris-Titan/mendix-agentic#release --scope project` + `plugin install` → `mendix-agentic@mendix-agentic Version: 1.9.0`. The installed `hooks/session-start.mjs`, run with a SessionStart event in that workspace (with a minimal `mendix-project.json`; without one it stays silent by design), printed the core, matching the installed `core.md`, then "This session" (`spb-127-evidence/session-start-from-release.txt`). The machine's real config was not touched.

Close-out (2026-11-04): unblocked SPB-102 (moved to ready) and SPB-134 (criteria written, moved to ready). Nothing invalidated; no decision records exist. Fresh-install proof without touching the machine record: a throwaway CLAUDE_CONFIG_DIR (noted here, not yet in the README).
