---
id: SPB-189
title: "Drop Titan Time's and WebCoQuote's own read-the-system-prompt rule once they take the suite release"
type: chore
status: in-progress
priority: P3
epic: SPB-097
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-189 — Drop Titan Time's and WebCoQuote's own read-the-system-prompt rule once they take the suite release

## Context

SPB-155 put 'read mendix://studio-pro/system-prompt first' in the suite core. TT's workspace CLAUDE.md (line ~43) and WQ's stopgap carry their own copy; remove after each takes the release. WebCoQuote: local edit only, tooling is never committed there.

## Acceptance criteria

- [ ] 

## Notes

2026-11-05: Titan Time half done (workspace CLAUDE.md rule 3 now only confirms the instance marker; the 1.18.0 core carries the rule). WebCoQuote half with the WebCoQuote rollout (local only).
