---
id: SPB-139
title: Final-pass docs say a Studio Pro left open by --no-force closes once Josh answers its save prompt
type: chore
status: in-progress
priority: P3
epic: 
estimate: S
assignee: josh
labels: [starter, docs]
depends_on: []
requested_by: 
---

# SPB-139 — Final-pass docs say a Studio Pro left open by --no-force closes once Josh answers its save prompt

## Context

From SPB-097's live proof (2026-12-11, planning/reviews/SPB-097-evidence/live-notes.txt step 3): after revive.mjs --model-service --no-force reports it couldn't close Studio Pro, Studio Pro's close request stays pending behind its save prompt, and answering Save or Discard closes it at once (Discard did within 20 s); only Cancel leaves it open. The final-pass docs say to hand it to Josh to save and close, which suggests he must close it himself. Also the user-facing message is a plain sentence; NOT-CLOSED is only an internal marker.

## Acceptance criteria

- [ ] The starter's final pass and `open-studio-pro` SKILL.md say that after `--no-force` can't close Studio Pro, Josh answers its save prompt (Save or Discard) and Studio Pro then closes by itself; Cancel leaves it open
- [ ] The quoted message matches what revive prints (not the internal NOT-CLOSED marker); the starter's doc test still passes

## Notes
