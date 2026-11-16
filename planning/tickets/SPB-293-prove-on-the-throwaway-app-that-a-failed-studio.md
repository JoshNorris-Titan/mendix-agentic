---
id: SPB-293
title: Prove on the throwaway app that a failed Studio Pro commit, push or pull that changed nothing gives the ask back
type: task
status: backlog
priority: P3
epic: SPB-097
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-293 — Prove on the throwaway app that a failed Studio Pro commit, push or pull that changed nothing gives the ask back

## Context

Found in SPB-291's close-out (2026-11-16). The give-back rule (lib/vc-pass.mjs untouched) is tested on its own, and vc.mjs is only checked by its source text to call it at each step; it has never run against a real Studio Pro failure. Trigger: reproduce TT-834's case on the throwaway (local app running, so Version Control > Commit is missing), then a push and a pull that fail with nothing changed, and confirm the retry is allowed without a new message, and that a cancelled Commit window keeps the ask spent.

## Acceptance criteria

- [ ] 

## Notes
