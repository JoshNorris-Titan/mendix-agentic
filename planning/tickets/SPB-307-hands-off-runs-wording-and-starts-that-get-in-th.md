---
id: SPB-307
title: "Hands-off runs: wording and starts that get in the way"
type: bug
status: done
priority: P3
epic: 
estimate: M
assignee: josh
labels: [versions]
depends_on: []
requested_by: 
---

# SPB-307 — Hands-off runs: wording and starts that get in the way

## Context

run.mjs and the review page say Josh approved, whoever pressed the button. The note for a version with no row says "no hands-off run" while --unproven allows one. start.mjs and merge.mjs refuse a checkout left dirty by an interactive start's generated files. A status wording in run.md is one the approval hook refuses.

## Acceptance criteria

- [x] The page and the log name who approved, or say it isn't known
- [x] The unproven note and --unproven say the same
- [x] Generated files a start rewrote don't stop start.mjs or merge.mjs, and a real change still does
- [x] Every command run.md gives passes the approval hook

## Notes
- **2026-12-28: released in 3.7.0 (0996f261).** Reviewed by fresh reviewers, findings fixed. Evidence in `planning/reviews/spb-307-evidence/` unless another place is named.
  - #1: page, log and record say when, and that who approved isn't known; the plan heading changed with it.
  - #2: the note and `--unproven` say the same (`tests-related.txt`).
  - #3: live on 11.12.9; hand edits, staged changes and swapped parameters still refuse (`round-3-probe.txt`, `round-3-pairs.txt`: 151 of 152 real pairs recognised, the other is a real hand edit).
  - #4: every command `run.md` gives passes the approval hook, by test. Changed tests 72 of 72.
