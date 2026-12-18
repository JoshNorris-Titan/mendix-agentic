---
id: SPB-143
title: "research-notes.md entry for SPB-097's live finding"
type: chore
status: in-progress
priority: P3
epic: 
estimate: S
assignee: josh
labels: [docs]
depends_on: []
requested_by: 
---

# SPB-143 — research-notes.md entry for SPB-097's live finding

## Context

From SPB-097 (2026-12-11): planning/research-notes.md has no entry for SPB-097. Its live proof (planning/reviews/SPB-097-evidence/live-notes.txt) found that a Studio Pro opened by hand has no model service and revive.mjs --model-service reopens it once (2 m 49 s on 11.12.6), that --no-force leaves an unsaved Studio Pro open behind its save prompt and it closes once the prompt is answered, and that the setup approval lets jobs.mjs and restructure.mjs write during setup and refuses for good after end.

## Acceptance criteria

- [ ] `planning/research-notes.md` has an SPB-097 entry with the live findings (revive --model-service reopen and time, --no-force and the save prompt, the setup approval's start/end) and a link to `planning/reviews/SPB-097-evidence/live-notes.txt`
- [ ] `node planning/tools/build-research-notes.mjs` regenerates `research-notes.html` with it

## Notes
