---
id: SPB-050
title: "vc.mjs stops at Studio Pro's 'project contains errors' question before a commit"
type: bug
status: in-progress
priority: P3
epic: 
estimate: 
assignee: josh
labels: [suite]
depends_on: []
requested_by: 
---

# SPB-050 — vc.mjs stops at Studio Pro's 'project contains errors' question before a commit

## Context

Found closing SPB-047 (2026-11-18). On 11.15 (Ameristar proof copy, which has model errors), Studio Pro's Version Control > Commit first asks a Warning "The project contains errors. Do you still want to commit?" (_Yes / _No, buttons named only by their text) before the Commit window. `sp-merge.ps1`'s Commit-Window waits only for "Commit" (or Error / Sign In), so `vc.mjs commit`, and since 2.17.0 a `vc.mjs pull` over local changes, fail after 90 s with "none of 'Commit'" and leave the Warning open, which keeps Version Control busy until someone answers it. Not seen on 11.12.6 (the throwaway has no errors). Whether Claude should ever commit an app with errors is Josh's call; today the step just stalls.

Also seen: a proof copy's local bare remote needs `refs/notes/mx_metadata` (Studio Pro's fetch fails with exit 128 without it). The copy rule in CLAUDE.md could say to push the notes ref when making the bare.

## Acceptance criteria

- [ ] Josh decides: answer No and refuse with "the app has errors" (recommended), or answer Yes
- [ ] `sp-merge.ps1` handles the Warning that way on commit and on the pull's local commit, and closes it; the failure names the cause
- [ ] Proven on an app with errors (11.15 proof copy) and on the throwaway

## Notes
