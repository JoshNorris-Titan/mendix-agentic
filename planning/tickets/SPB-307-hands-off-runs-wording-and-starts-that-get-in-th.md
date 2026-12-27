---
id: SPB-307
title: "Hands-off runs: wording and starts that get in the way"
type: bug
status: in-progress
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

- [ ] The page and the log name who approved, or say it isn't known
- [ ] The unproven note and --unproven say the same
- [ ] Generated files a start rewrote don't stop start.mjs or merge.mjs, and a real change still does
- [ ] Every command run.md gives passes the approval hook

## Notes
