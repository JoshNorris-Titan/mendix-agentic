---
id: SPB-115
title: Proof runs opt out of workspace trust by default, and workspace-doctor shows the trust state
type: story
status: in-progress
priority: P3
epic: 
estimate: 
assignee: josh
labels: [suite, autonomous]
depends_on: []
requested_by: 
---

# SPB-115 — Proof runs opt out of workspace trust by default, and workspace-doctor shows the trust state

## Context

Follow-ups from SPB-105 (2.27.0): kickoff now trusts every workspace unless trustWorkspace is false. A proof copy made for a test may not want to be trusted in Claude Code by default, and nothing outside kickoff shows whether a workspace is trusted (node lib/workspace-trust.mjs --check only by hand).

## Acceptance criteria

- [ ] Josh decides whether proof copies (the throwaway, *-proof copies) default to `trustWorkspace: false`; if yes, the copy steps or the setting's default say so
- [ ] `workspace-doctor.mjs` prints whether the workspace is trusted in Claude Code and whether `trustWorkspace` opts it out, with a test

## Notes
