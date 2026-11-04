---
id: SPB-134
title: "Prove on a real hands-off run that a phase's leftovers are stopped and recorded"
type: task
status: in-progress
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

- [ ] A real hands-off run on suite 1.9.0 or later (spb-starter or a proof copy, never a real checkout) runs a ticket whose Phase B starts the mirror's dev server
- [ ] Phase B moves on within seconds of its session's result (timestamps from the run log)
- [ ] `<ticket>-run.json`'s phase B `leftRunning` names the vite process as stopped, and Studio Pro and the backup-push hook (if `backup.autoPush`) were kept running
- [ ] The phase's session log is complete stream-json (it parses to the end, with its result line)

## Notes

Groomed at SPB-127 close-out (2026-11-04): 1.9.0 is released, so this can run on the next real hands-off run.

**Gate 1 (2026-11-04):** `planning/reviews/spb-134-gate-1.html`, waiting for Josh. Suite on main is 1.11.2 (the run loads it from the repository); spb-starter has no `backup` block, so `backup.autoPush` is its default, off.

Gate 1 approved by Josh (2026-11-04): "go, all recommended" (screen-change practice ticket I write; Titan Time left open; backup push off, its check not applicable).
