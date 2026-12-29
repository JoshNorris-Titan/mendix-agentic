---
id: SPB-293
title: "The error check after Studio Pro reopens: a first clean can be wrong, and a fresh answer can read as stale"
type: bug
status: done
priority: P2
epic: SPB-253
estimate: S
assignee: josh
labels: [versions]
depends_on: []
requested_by: 
---

# SPB-293 — The error check after Studio Pro reopens: a first clean can be wrong, and a fresh answer can read as stale

## Context

Found by SPB-256's runs on 11.15.0 (2026-12-23). (1) Once in seven fresh opens, about 5 s after a microflow was given an undefined variable, ped_check_errors answered "No errors found.", and check-all.mjs said CLEAN: Studio Pro's checker had not run yet. tested-limits.md knows this for 11.17's first check; the suite takes the answer as clean on both, so a session's first check after a reopen can clear a broken document. (2) Studio Pro numbers its checks from 1 again after a reopen, and check-all.mjs compares with the number kept in .claude/state/last-check-id, so a fresh list of errors with the same number reads as STALE for good (three opens in a row).

## Acceptance criteria

- [x] The first clean answer after Studio Pro opens is asked again before it clears anything, in `check-all.mjs` and in the hooks.
- [x] A check number from an earlier Studio Pro never makes a fresh answer stale.
- [x] A check number repeated within one Studio Pro still reads as stale.
- [x] Both are shown on 11.15.0 and 11.17.0 with several fresh opens. Released.

## Notes

**Closed 2026-12-26, released in suite 3.6.0.** Each diff was reviewed by an agent with no context, and the criteria matched to the evidence by another:
  1. After fresh opens a clean answer was asked again and compared with mx check; the broken flow was reported by check-all and never cleared by the hook. planning/reviews/spb-293-evidence/first-check-11.15.0.txt, first-check-11.17.0.txt
  2. Second open: the numbers began at 1 (11.15.0) and 2 (11.17.0) again and the errors were taken as fresh. Test 'numbers <v>: ... another Studio Pro's never counts'. planning/reviews/spb-293-evidence/first-check-11.15.0.txt
  3. 11.17.0: 'the same number after a write is stale: STALE ... repeated'; 11.15.0: the hook said check ID 11 was repeated after a write. planning/reviews/spb-293-evidence/first-check-11.17.0.txt, first-check-11.15.0.txt
  4. Final code: 2 fresh opens on each, all as wanted; the round before: 6 on 11.15.0 and 18 on 11.17.0. planning/reviews/spb-293-evidence/ (and after-review-1/). Tags mendix-agentic--v3.6.0 and remote branch release both at a6cee84f (git ls-remote).
- What the work showed to be wrong above:
  - Context puts it on 11.15.0 and 11.17 only. It happens on 11.12.2 and 11.12.6 too, and can last past 85 s after an open (research-notes.md, spb-293-evidence/raw-*.txt).
