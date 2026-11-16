---
id: SPB-023
title: Proof copies need a git remote or Studio Pro 11.15 fails to open them
type: task
status: in-progress
priority: P3
epic: 
estimate: 
assignee: josh
labels: [docs]
depends_on: []
requested_by: 
---

# SPB-023 — Proof copies need a git remote or Studio Pro 11.15 fails to open them

## Context

SPB-015: a copied 11.15 checkout with its remote removed opened with Oops Unable to find system property and every MCP call returned 400. Pointing it at a local bare repo fixed it. Add this to the proof-copy instructions.

## Acceptance criteria

- [ ] The proof-copy guidance (the "Proving a change" rule in `CLAUDE.md`, plus `tested-limits.md` where Studio Pro behaviour is recorded) says a copied checkout must keep a git remote, and how: point it at a local bare repo (`git init --bare <copy>-remote.git`, `git remote set-url origin <that>`), never the team server.
- [ ] It names the symptom ("Oops: Unable to find 'system' property", every MCP call returning 400) so a session recognises it.

## Notes
