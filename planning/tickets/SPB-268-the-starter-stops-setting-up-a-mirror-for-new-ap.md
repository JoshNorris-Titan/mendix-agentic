---
id: SPB-268
title: The starter stops setting up a mirror for new apps
type: story
status: done
priority: P1
epic: SPB-265
estimate: M
assignee: josh
labels: [mirror]
depends_on: []
requested_by: 
---

# SPB-268 — The starter stops setting up a mirror for new apps

## Context

Child of SPB-265. Remove scaffold-mirror and every mirror step, setting and test from plugins/mendix-starter; new apps get the six gates.

## Acceptance criteria

- [x] The starter no longer has a skill or step that sets up a mirror; new-mendix-project has no mirror step.
- [x] A new app's settings hold none of the retired mirror settings, and write screenDemo.target "app".
- [x] Every gate the starter names is one of the six, tied to its job (understand, plan, build, review, prove, summary).
- [x] Starter tests pass (7/7), with a mutation check showing the gate test fails when a number drifts.
- [x] A fresh no-context reviewer checked the diff; its findings were fixed.
- [x] Ships in the starter's next major release, depending on suite ^2.0.0 (starter 2.0.0, tag mendix-starter--v2.0.0, commit 91d34e5; plugin.json dependency `^2.0.0`).

## Notes

- 2026-11-13: Done by a worktree agent (commits a1bbee4, c1e6c21), merged to main (f853c81). Evidence: planning/reviews/spb-268-evidence/ (changed-files.txt, grep-mirror.txt, tests-2.txt 7/7, negative-check-2.txt mutation check). Medium review by a fresh agent: two findings (gate test didn't tie numbers to roles; template lacked screenDemo.target "app"), both fixed in c1e6c21.
