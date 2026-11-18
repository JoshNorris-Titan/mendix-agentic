---
id: SPB-046
title: Push and pull run without an ask, the same as commit
type: chore
status: in-progress
priority: P2
epic: 
estimate: 
assignee: josh
labels: [suite]
depends_on: []
requested_by: 
---

# SPB-046 — Push and pull run without an ask, the same as commit

## Context

Josh asked (2026-11-18) for push and pull to follow the same rules as commit in guard-vc. SPB-007 (2.4.0) let a commit run without his ask; push, pull, switch and new branch kept needing one. Without this, Claude stops to ask for every push or pull.

## Acceptance criteria

- [ ] guard-vc gives push and pull a pass whatever Josh's latest message says (no message too), spending none of his asks
- [ ] A commit or pull that has to combine does it by rebase without an ask, by merge when his latest message says "merge" and not "rebase"; a push never combines
- [ ] Switch and new branch still need his ask with the branch named, once per message; main session, own workspace, vc.mjs-only and hands-off refusals unchanged
- [ ] vc.mjs, version-control SKILL.md, README, core.md, the settings floor rule, gate-2-plan and research notes say the new rule; no doc still says push or pull waits for Josh
- [ ] Plugin tests pass (apart from failures that also fail on unchanged code)
- [ ] Diff reviewed by a fresh no-context subagent, findings handled
- [ ] Released as 2.16.0: CHANGELOG, tag, `release` branch moved to the tag

## Notes

**Gate 1 (2026-11-18):** page `planning/reviews/spb-046-gate-1.html`. Answers: combining with newer server work happens without an ask, by rebase, merge only when his message says merge; switch and new branch keep needing his ask.
