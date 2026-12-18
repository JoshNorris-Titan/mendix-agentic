---
id: SPB-237
title: Suite scripts print a raw stack trace in a workspace with no autonomous block
type: bug
status: in-progress
priority: P3
epic: 
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-237 — Suite scripts print a raw stack trace in a workspace with no autonomous block

## Context

From SPB-132's review (2026-12-18, probe 9). In a workspace whose .claude/mendix-project.json has no autonomous block, skills/autonomous/scripts/config.mjs throws while it is loaded, before setup-approval.mjs's own try/catch, so setup-approval.mjs start/begin/end (and the other CLIs that import config.mjs) print a raw Node stack trace instead of a one-line REFUSED naming the missing block. Predates SPB-132. Catch it in each CLI (or make config.mjs export an error instead of throwing at import) and print one plain line, with a test.

## Acceptance criteria

- [ ] 

## Notes
