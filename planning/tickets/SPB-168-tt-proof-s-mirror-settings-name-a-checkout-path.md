---
id: SPB-168
title: "tt-proof's mirror settings name a checkout path with its backslashes stripped"
type: bug
status: in-progress
priority: P3
epic: SPB-097
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-168 — tt-proof's mirror settings name a checkout path with its backslashes stripped

## Context

Found in SPB-128 (2026-11-04): C:\Users\Josh\Mendix\tt-proof\ui\mirror.config.json has checkout "C:UsersJoshMendix<TAB>t-proofmain" (backslashes lost, the \t read as a tab), so the proof copy's mirror can't find its checkout and its provenance never matches. Likely written through a shell heredoc that ate the backslashes. Fix the value (forward slashes, as wq-proof uses) and check whether the tool that wrote it can do this again.

## Acceptance criteria

- [ ] 

## Notes
