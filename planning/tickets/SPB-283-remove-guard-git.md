---
id: SPB-283
title: Remove guard-git and replace it with permission deny rules for the git commands that destroy uncommitted work
type: task
status: in-progress
priority: P1
epic: SPB-097
estimate: M
assignee: josh
labels: [suite, git, hooks]
depends_on: []
requested_by: 
---

# SPB-283 — Remove guard-git and replace it with permission deny rules for the git commands that destroy uncommitted work

## Context

guard-git (`plugins/mendix-agentic/hooks/guard-git.mjs`, ~1,300 lines) reads every shell command and every script
an interpreter runs, to keep git from changing a Mendix checkout. On 2026-11-13 it refused 79 of the suite's own
scripts (`planning/reviews/spb-283-evidence/sweep.before.txt`): it treats any script that mentions git and contains
words like "exec" or "system" as running git, and it cannot let through suite scripts that run git by design. In the
SPB-269 rollout that meant about 50 refusals, skipped checks, a hand-run upgrade (14-minute stall) and an agent losing
7 minutes. Most of its size goes on catching deliberate evasion, which Claude doesn't attempt.

Josh decided (2026-11-13) to remove it and keep only permission deny rules for the git commands that throw away
uncommitted model work. In a Mendix workspace, model changes stay uncommitted for a whole ticket, so these are the
real risk. He chose to deny exactly these six, and nothing else:

`git reset`, `git checkout`, `git restore`, `git clean`, `git stash`, `git switch`

Deliberately NOT denied (Josh's choice): commit, push, merge, rebase, cherry-pick, revert, pull, branch -d/-D, tag,
worktree remove, rm, mv, add, and `git -C …` forms.

Unchanged: `guard-vc.mjs` (vc.mjs runs only on Josh's word) and `guard-exec.mjs` (mxcli and shell writes into the
checkout).

## Acceptance criteria

- [ ] `hooks/guard-git.mjs`, its entry in `hooks/hooks.json` and `test/guard-git-paths.test.mjs` are removed; any
      code that imported from guard-git (check guard-vc, guard-exec, hooks tests, lib) still works without it.
- [ ] The suite delivers the deny list to every project: the upgrade script adds the six rules, both as
      `Bash(git <cmd>:*)` and `PowerShell(git <cmd>:*)`, to the project's `.claude/settings.json` `permissions.deny`
      without removing anything the project already has; workspace-doctor warns when any of the six is missing.
- [ ] Tested that the `PowerShell(...)` rule form actually blocks `git reset --hard` from the PowerShell tool (and
      `Bash(...)` from Bash); if PowerShell rules don't match, the gap is written in the README and filed as a ticket.
- [ ] Re-running `planning/reviews/spb-283-evidence/sweep.mjs` (or confirming the hook is gone) shows no suite script
      refused for git; output saved as `sweep.after.txt`.
- [ ] Docs no longer describe guard-git: plugin `README.md`, `core.md`, `skills/studio-pro-authoring`, rules files,
      `planning/research-notes.md` (+ regenerated `.html`). SPB-250's `Array.of`/`.at()` workaround comment in
      `hooks/open-on-start.mjs` is removed or reworded.
- [ ] All plugin tests green (`node --test plugins/mendix-agentic/test/*.test.mjs`); new tests cover the upgrade adding
      the rules (idempotent, keeps existing entries) and doctor flagging a missing one.
- [ ] Shipped as a mendix-agentic release; CHANGELOG leads with what a project must do (run the upgrade; the deny
      rules arrive in its settings; git commits/pushes are no longer refused by a hook). Projects upgraded per their
      rules (WebCoQuote working tree only).
- [ ] Parked SPB-251 cancelled, pointing here.

## Notes

- 2026-11-13: first written as "fix guard-git's false refusals"; an implementer was started and stopped before it
  changed anything. Rewritten to removal after Josh weighed the guard's cost against non-Mendix projects that run fine
  without one.
- Deny rules match the start of the command text, so `git -C <path> reset` is not caught. Josh accepted that.
- WebCoQuote's "no model commit without Josh's word" rule (SPB-240) was enforced partly by guard-git. With commit and
  push no longer denied, it rests on Claude Code's normal permission prompt, the project's CLAUDE.md and guard-vc.
  Josh, 2026-11-13: not needed there either — for every project the worst case is an unwanted commit he reverts. No commit/push deny rules anywhere.
