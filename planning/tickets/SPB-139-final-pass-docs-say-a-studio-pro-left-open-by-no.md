---
id: SPB-139
title: Final-pass docs say a Studio Pro left open by --no-force closes once Josh answers its save prompt
type: chore
status: in-review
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

- [x] The starter's final pass and `open-studio-pro` SKILL.md say that after `--no-force` can't close Studio Pro, Josh answers its save prompt (Save or Discard) and Studio Pro then closes by itself; Cancel leaves it open
- [x] The quoted message matches what revive prints (not the internal NOT-CLOSED marker); the starter's doc test still passes

## Notes
- 2026-12-18 (released in mendix-agentic 2.36.0 and mendix-starter 2.3.3): AC1 — manual-steps.md and open-studio-pro/SKILL.md say it's usually the save prompt: Discard closed Studio Pro by itself (proven, SPB-097), Save expected but not tried, Cancel leaves it open; with no prompt showing Josh closes it himself; then --no-force again. Wording narrowed after review (the first version claimed Save was proven). AC2 — both quote revive.mjs's notClosed exactly; a starter test imports notClosed and checks both docs, failing on a negation (`SPB-139-evidence/review-fix.txt`); starter tests 16/16. Follow-up: SPB-212 (reword revive's message).
