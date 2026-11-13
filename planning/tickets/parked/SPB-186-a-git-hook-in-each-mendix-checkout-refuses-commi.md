---
id: SPB-186
title: A git hook in each Mendix checkout refuses commits and ref changes from Claude sessions
type: story
status: backlog
priority: P2
epic: SPB-097
estimate: M
assignee: josh
labels: [suite]
depends_on: []
requested_by: 
---

# SPB-186 — A git hook in each Mendix checkout refuses commits and ref changes from Claude sessions

## Context

Decided by SPB-171 (2026-11-05). The suite's git guard reads command text, so a git whose name is
built while the command runs (PowerShell `&("{0}it" -f 'g')`), a program that runs git from a file the
guard doesn't read (`cscript x.vbs`), or a program git itself runs from the user's config (a
textconv or diff program) can still commit in the Mendix checkout. Reading text can't close that
class. The second line of defence is a hook inside the checkout's own `.git/hooks` that refuses when
the git process runs inside a Claude Code session (`CLAUDECODE` is set). `reference-transaction`
catches every ref change (commit, reset, branch move, update-ref) and isn't skipped by `--no-verify`.
Hooks in `.git/hooks` are not versioned, so nothing reaches the team. Studio Pro's own commits must
still pass: Studio Pro launched by the suite inherits the session's environment today
(`open-studio-pro`'s `launch-core.ps1` uses `Start-Process`), so the launch must drop `CLAUDECODE`.

## Acceptance criteria

- [ ] Proven first on the throwaway app: whether Studio Pro's commit, pull and push run the checkout's hooks at all, and with which environment; recorded in Notes before anything ships
- [ ] The suite installs a `reference-transaction` hook (and `pre-commit`, `pre-push`) in the Mendix checkout that refuses with a plain message when `CLAUDECODE` is set; an existing hook there is kept and chained, never overwritten
- [ ] `open-studio-pro` starts Studio Pro without `CLAUDECODE` (or any other Claude Code session variable) in its environment
- [ ] On the throwaway app: a commit made by a built-name git (`&("{0}it" -f 'g') commit`) from a Claude session is refused; a commit and push from Studio Pro (launched by the suite and by hand) still succeed
- [ ] Session start or the workspace doctor says when a project's checkout is missing the hook, and installs it on Josh's word
- [ ] The hook acts only on local branch and HEAD changes (`refs/heads/*`, `HEAD`), not on remote-tracking or notes refs, so `git fetch` from a session still works
- [ ] The suite's sanctioned commit route still works: a hands-off run's Phase C `commit.mjs` (`git switch -c`, `git commit`, `git push`, run inside `claude -p`) passes, via a bypass that only that script can use after its gate checks; proven by one hands-off run on the throwaway
- [ ] The suite's docs say what the hook covers and what it doesn't (a command that sets `core.hooksPath` or turns hooks off on purpose)
- [ ] Shipped as a suite release with a `CHANGELOG.md` entry naming what each project must do to take it

## Notes

Rejected in SPB-171: refusing every command whose program name isn't a plain word (breaks `$PYTHON`-style commands and still misses `cscript` and git's own config-run programs).
