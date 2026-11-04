---
id: SPB-141
title: "Fix or retire Titan Time's eight known mirror test failures"
type: task
status: backlog
priority: P2
epic: SPB-097
estimate: S
assignee: josh
labels: [titan-time]
depends_on: [SPB-137]
requested_by: 
---

# SPB-141 — Fix or retire Titan Time's eight known mirror test failures

## Context

Left over from moving Titan Time's mirror onto the suite engine (SPB-126, SPB-137). Four test/P1 before-proofs (TT-742, TT-814, TT-815, TT-817) assert the older model; four test/P3/widgets ProgressBar goldens expect a widget the checkout's build doesn't have. They are Titan Time's own tests, not the suite's.

## Acceptance criteria

- [ ] Each of the eight failures is either fixed in Titan Time's mirror or retired with the reason written in the mirror's `DIVERGENCES.md`
- [ ] `npx vitest run` in Titan Time's mirror has no failures

## Notes
