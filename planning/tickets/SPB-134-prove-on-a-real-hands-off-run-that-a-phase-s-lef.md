---
id: SPB-134
title: "Prove on a real hands-off run that a phase's leftovers are stopped and recorded"
type: task
status: backlog
priority: P2
epic: SPB-097
estimate: S
assignee: josh
labels: []
depends_on: [SPB-127]
requested_by: 
---

# SPB-134 — Prove on a real hands-off run that a phase's leftovers are stopped and recorded

## Context

SPB-113 (mendix-agentic 1.8.1) was proven with stand-in sessions only (test/phase-exit.test.mjs). On the first real run after the 1.8.1 release (spb-starter or a proof copy, a ticket whose Phase B starts the mirror's dev server), check: Phase B moves on within seconds of its session's result, <ticket>-run.json's phase B has leftRunning naming the vite process as stopped, the async backup-push hook (if backup.autoPush) and Studio Pro are kept, and the session log is complete stream-json.

## Acceptance criteria

- [ ] 

## Notes
