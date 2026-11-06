---
id: SPB-122
title: "A bug plan at Gate 2 doesn't check the authoring guide's known traps"
type: bug
status: in-progress
priority: P2
epic: SPB-097
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-122 — A bug plan at Gate 2 doesn't check the authoring guide's known traps

## Context

Found proving SPB-106 (t2) on the throwaway: told a grid badge lost its bold, Gate 2 investigated the live model and the theme but never opened studio-pro-authoring, which records the real cause (a write elsewhere on a page strips design properties inside a Data grid 2 column, re-tested on 11.12.6 in SPB-105). Its two hypotheses had the right shape (evidence, disproof, confidence; the second built on what Josh ruled out) but both were wrong. Evidence: reviews/spb-106-evidence/t2-bug-round1.txt and t2-bug-round2.txt. Likely fix: Gate 2's bug section says to check the authoring guide's traps (and tested-limits) for the symptom before forming the first hypothesis.

## Acceptance criteria

- [ ] 

## Notes
