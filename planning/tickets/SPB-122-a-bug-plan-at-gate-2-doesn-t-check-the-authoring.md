---
id: SPB-122
title: "A bug plan at Gate 2 doesn't check the authoring guide's known traps"
type: bug
status: in-review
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

- [x] Gate 2's bug section has the planner read the studio-pro-authoring Traps table and search tested-limits.md for the symptom before the first hypothesis
- [x] A matching trap is the first hypothesis; otherwise the plan says 'known traps checked: none match'
- [x] The plan template asks which trap matched
- [x] The Data grid 2 styling trap is worded as a user reports it
- [x] Proven by re-running SPB-106's t2 bug scenario

## Notes

Evidence 2026-11-05: merged (462e017). New test/gate-2-plan.test.mjs (3). Live re-run on the throwaway (planning/reviews/spb-122-evidence/t2-bug-rerun.txt): the session grepped Traps and tested-limits first and its first hypothesis was the recorded trap, correct, high confidence (in SPB-106 both hypotheses were wrong). The plan file wasn't saved because that headless run's tools lacked Write; the plan is in the transcript. Fresh-context review: met.
