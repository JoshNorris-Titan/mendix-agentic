---
id: SPB-293
title: "The error check after Studio Pro reopens: a first clean can be wrong, and a fresh answer can read as stale"
type: bug
status: in-progress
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

- [ ] The first clean answer after Studio Pro opens is asked again before it clears anything, in `check-all.mjs` and in the hooks.
- [ ] A check number from an earlier Studio Pro never makes a fresh answer stale.
- [ ] A check number repeated within one Studio Pro still reads as stale.
- [ ] Both are shown on 11.15.0 and 11.17.0 with several fresh opens. Released.

## Notes
