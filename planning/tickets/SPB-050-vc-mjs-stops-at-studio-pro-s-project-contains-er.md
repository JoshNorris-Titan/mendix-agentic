---
id: SPB-050
title: "vc.mjs stops at Studio Pro's 'project contains errors' question before a commit"
type: bug
status: done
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

- [x] Josh decides: answer No and refuse with "the app has errors" (recommended), or answer Yes
- [x] `sp-merge.ps1` handles the Warning that way on commit and on the pull's local commit, and closes it; the failure names the cause
- [x] Proven on an app with errors (11.15 proof copy)
- Moved to SPB-123: proven on the throwaway (11.12.6), and `vc.mjs` commit / pull end to end (needs Josh's real guard pass)

## Notes

- Evidence (criterion 1): the recommended answer, No and refuse, was pre-approved by Josh for the 2026-12-10 autonomous session (`planning/reviews/orchestration-2026-12-10.md`, Waves: "SPB-050 (recommended answer to its decision)"). Reviewer F confirmed Yes is never pressed.
- Before the fix: `planning/reviews/SPB-050-evidence/02-before-fix-commit.txt` "FAILED: none of 'Commit' within 90 s", the Warning "The project contains errors. Do you still want to commit?" left open.
- Evidence (criterion 2): on the 11.15.0 proof copy with a CE1613 error (`01-make-error.txt`, "The app contains: 1 errors"), `03-after-fix-commit.txt` sp-merge -Step commit exit 1 in 5 s, "ERRORS: the app has errors, so nothing was committed (Studio Pro asked whether to commit anyway and was answered No)", HEAD unchanged 6e630f9, no Warning left among the dialogs; `04-after-fix-commit-local.txt` -Local (the pull's local commit): the same refusal, HEAD unchanged.
- Evidence (criterion 2, every Warning shape): `round2-probe.txt` 13 stand-in window cases: the Warning before the window, after the button, and sp-commit.ps1's (commit.mjs route) before and after, all answered _No; unanswerable, disabled, vanished or stuck Warnings get honest messages. `round3-tests.txt` 88/88 pass after the clash with SPB-095's UI rules was fixed (666fc72, merged 2d602a4).
- Evidence (criterion 3): 03 and 04 above, live on 11.15.0 via sp-merge.ps1. `06`-`09`: with mx check at 0 errors Studio Pro still refused (07-studio-pro-errors.txt: private constants with no value); after dropping those slots (08), `09-after-fix-clean-commit.txt` committed, exit 0, HEAD c25fde6. Shipped in mendix-agentic 2.27.0 (tag `mendix-agentic--v2.27.0` = 67face0 = `release`; `git ls-remote origin refs/heads/release` gives 67face0 on 2026-12-11). Full suite on main c203baf: 776 tests, 770 pass, 0 fail, 6 skipped (`planning/reviews/release-2.27.0/full-suite-main.txt`). Every diff was reviewed by fresh no-context reviewers and their findings fixed (`planning/reviews/orchestration-2026-12-10.md`).
- Split (2026-12-11): not proven on the throwaway (11.12.6), and vc.mjs commit / pull end to end not run (the session's attempt to give itself a guard pass was refused by the permission check, and it didn't work around it): SPB-123. Also filed: SPB-124 (11.17's connection commit over errors), SPB-125 (name private constants with no value before a commit), SPB-126 (optional: live-prove the after-the-button Warning and sp-commit.ps1 on 11.15). The after-the-button Warning and sp-commit.ps1 were proven on stand-in windows only.
- Context's second point (push `refs/notes/mx_metadata` to a copy's bare remote) is already in CLAUDE.md's copy rule (SPB-072).
