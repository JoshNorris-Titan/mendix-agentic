---
id: SPB-309
title: Small holes in the checks around a model change
type: bug
status: done
priority: P2
epic: 
estimate: M
assignee: josh
labels: [versions]
depends_on: []
requested_by: 
---

# SPB-309 — Small holes in the checks around a model change

## Context

The hooks watch a server named mendix; one named mendix-studio-pro isn't watched. In an app stored as many files, a change that is only in the .mpr isn't seen as unreviewed. lib/mpr-settle.mjs takes the app as saved after 8 s without a write, and 11.16.0 once took 12 s.

## Acceptance criteria

- [x] A Studio Pro connection under any name is watched, or session start says it isn't
- [x] A change only in the .mpr after the review is named
- [x] A write as slow as 12 s isn't missed, without making every check wait longer

## Notes
- 2026-12-25 (review of the 3.6.0 notes): the waits in `hooks/after-tool.mjs` can add up to more than the hook's 30 s limit, so its message could be lost.
- **2026-12-28: released in 3.7.0 (0996f261).** Reviewed by fresh reviewers, findings fixed. Evidence in `planning/reviews/spb-309-evidence/` unless another place is named.
  - #1: session start names a Studio Pro connection under any other name.
  - #2: the change list and `gate-result.mjs` name a document moved to another folder.
  - #3: writes landing up to 26 s after they were sent are waited for; with none under way the wait is as before (the reviewers' probes rerun on the merged code).
  - The note of 2026-12-25 is closed too: the check after a write ends inside its hook's time.
