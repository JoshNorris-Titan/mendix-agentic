---
id: SPB-046
title: Push and pull run without an ask, the same as commit
type: chore
status: in-review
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

- [x] guard-vc gives push and pull a pass whatever Josh's latest message says (no message too), spending none of his asks
- [x] A commit or pull that has to combine does it by rebase without an ask, by merge when his latest message says "merge" and not "rebase"; a push never combines
- [x] Switch and new branch still need his ask with the branch named, once per message; main session, own workspace, vc.mjs-only and hands-off refusals unchanged
- [x] vc.mjs, version-control SKILL.md, README, core.md, the settings floor rule, gate-2-plan and research notes say the new rule; no doc still says push or pull waits for Josh
- [x] Plugin tests pass (apart from failures that also fail on unchanged code)
- [x] Diff reviewed by a fresh no-context subagent, findings handled
- [x] Released as 2.16.0: CHANGELOG, tag, `release` branch moved to the tag

## Notes

**Gate 1 (2026-11-18):** page `planning/reviews/spb-046-gate-1.html`. Answers: combining with newer server work happens without an ask, by rebase, merge only when his message says merge; switch and new branch keep needing his ask.

**Evidence (2026-11-18).**
- Criteria 1–3: `test/guard-vc.test.mjs` — "SPB-046: a push or pull goes ahead whatever Josh's latest message says" (no message, "don't push", interrupted: all allowed, pass names no message); "the pass always carries a way to combine" (rebase default, merge only in a version-control message, push null); switch/branch tests (ask, branch named, once per message, declined prompt, sidechain) unchanged in behaviour.
- Criterion 4: version-control SKILL.md, README, core.md, settings floor rule, gate-2-plan (+ its test), vc.mjs, vc-pass.mjs comments, research notes (regenerated). Reviewer found no other file still saying push/pull waits for Josh.
- Criterion 5: `node --test plugins/mendix-agentic/test/*.test.mjs` → 552 pass, 2 fail. The 2 (lint-register "--command … no catalog", open-on-start "launch command quotes the workspace for Bash") also fail on unchanged 887a19b in a clean worktree.
- Criterion 6: fresh no-context review of `git diff 887a19b -- plugins/`. Findings fixed: an unrelated "merge" picked a merge (now needs a version-control message); a branch named in a non-request ("the push to main failed") made a push refuse (target now only when the message asks for the step); a pull over uncommitted changes with only the server ahead ran (now refused whenever the server has new work); stale comments in vc-pass.mjs and guard-vc.mjs. Noted, by design: "don't push" / a declined prompt no longer stops the guard; the skill tells Claude to hold off. The fixes were not re-reviewed.
- Criterion 7: mendix-agentic 2.16.0, commit 60b44b7, tag `mendix-agentic--v2.16.0`; `git ls-remote` shows main and release both at 60b44b7.
- Follow-up: SPB-047 (pull commits local changes first) depends on this; its Q2 recommendation (pull stays local unless asked to push) conflicts with 2.16.0, where a pull with work on both sides combines and pushes without an ask.
