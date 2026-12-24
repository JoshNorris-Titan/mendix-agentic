---
id: SPB-281
title: Git commands that discard work wait for a yes Josh types
type: story
status: in-progress
priority: P1
epic: 
estimate: 
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-281 — Git commands that discard work wait for a yes Josh types

## Context

Found by SPB-280 (its investigation, 2026-12-23). The git ask rules (lib/git-ask.mjs) for reset, checkout, restore, clean, stash and switch use the permission box, which one stray Enter or click can answer. Uncommitted model work for a whole ticket could be lost. Reuse the typed yes from 3.3.1. A plain refusal was dropped before because Josh must be able to approve a switch.

## Acceptance criteria

- [x] git reset, checkout, restore, clean, stash and switch are refused in Bash and PowerShell until Josh types the words shown, also with -C, in compound commands and inside another shell
- [x] The yes covers that one command in that folder, once, for ten minutes, and his next message takes it back
- [x] Forms that can't lose work, and commands that only mention these words, go through
- [x] A hands-off run, a session a program started and a subagent never run one

## Notes

- Evidence: `test/guard-discard.test.mjs`; 36 everyday commands tried by the main session against the final code, 0 wrong; in a real throwaway session with the plugin loaded, `git restore` on a changed file was refused and the change was still there.
- Reviewed by fresh reviewers in three rounds (nothing high; everyday misses and false alarms fixed, rarer ones documented in the README).
- The twelve ask rules stay as a second protection (cautious default): the box may follow the typed yes. `git checkout -b` needs the words, because it silently ends an unfinished merge.
- A yes Josh types hasn't been tried in a live session: SPB-295.
- Released in 3.5.0 (starter 3.1.1).
