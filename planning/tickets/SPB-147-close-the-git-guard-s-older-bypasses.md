---
id: SPB-147
title: "Close the git guard's older bypasses"
type: bug
status: done
priority: P1
epic: SPB-097
estimate: M
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-147 — Close the git guard's older bypasses

## Context

Two fresh reviews of the git guard during SPB-137 (suite 1.10.0) found gaps that predate it and reach the Mendix checkout with more than read-only git. 1.10.0 closed NAME=value and prefix commands (env, time, command, nice...). Still open: git spelled as g\it in bash; top-level options that take a separate value (--namespace, --attr-source) hiding the real subcommand (git -C <app> --namespace status commit -am x commits); read-only commands that write (diff --output=<file> truncates the .mpr; remote -v set-url; config --unset/--remove-section/--rename-section/-e; reflog expire/delete; branch with clustered or shortened flags like -df, --dele, or a positional name creating a branch); read-only commands that run programs (-c core.fsmonitor=..., grep --open-files-in-pager, GIT_EXTERNAL_DIFF, GIT_CONFIG_COUNT); git variables set without a literal NAME= (SetEnvironmentVariable, New-Item Env:, read/printf -v then export); shortened long options (reset --har/--mer/--kee) slipping past the destructive check; popd and chained relative -C resolved differently from git; prefix commands with options of their own (nice -n 5 git, env -i git, sudo -u me git, time -p git, command -p git) and NAME=value words with escaped spaces or mixed quoting (X=a\ b git) never judged; GNU env -C <dir> git changes folder. A folder change behind a prefix word (builtin cd app, command cd app, X=1 cd app) is not followed. PowerShell 5.1 passes quoted arguments holding " or ending in \ to git as more arguments than the tokenizer sees, which affects the general checks too. PowerShell 5.1 also ends an argument that starts with a quote at the closing quote ('x'--force reaches git as x and --force; 'app'--namespace=... as app and --namespace=...) where the tokenizer joins them as bash would, so a refusal can become a question and the target can be misread; and it drops an empty '' argument. (Curly quotes in PowerShell were fixed in 1.10.0; the free path refuses these forms since 1.10.0.)

## Acceptance criteria

- [x] Each gap listed in Context has a test in `guard-git-paths.test.mjs` that fails on 1.10.0 and passes after
- [x] Against a Mendix repo, every listed input gets deny (or ask, where it changes only a side repo)
- [x] A fresh-context review of the change finds no new way past the guard into a Mendix repo

## Notes

Groomed (2026-11-04, after SPB-163): no guard change since 1.10.0, so the listed gaps stand.

Started (2026-11-04). Gate 1 at `planning/reviews/spb-147-gate-1.html`, waiting on approval.

Gate 1 approved (2026-11-04, `planning/reviews/spb-147-gate-1.html`), recommended answers on both: (1) in a Mendix repo, allow only known read-only commands in shapes the guard fully understands, and refuse the rest with how to write it plainly; (2) git commands whose quoting PowerShell 5.1 reads differently are refused, with how to write them plainly.

Resumed (2026-11-05). Rounds 1-12 of the fresh-context review are fixed, each with tests (`planning/reviews/spb-147-evidence/review-*.txt`); round 11 was the first with no new way past. Round 12's here-document fix (0955398) checked: its test fails on the code before the fix (4 of 6 allowed) and passes after. Round 13 running.

Rounds 13 and 14 fixed with tests (`review-13.txt`, `review-14.txt`); suite 274/274. Josh (2026-11-05): let round 15 finish, fix what it finds, then close the ticket; anything later rounds would find goes in its own ticket.

Evidence (2026-11-05), moved to in-review:
- AC1: the Context's gaps are tested in `guard-git-paths.test.mjs`; on the 1.10.0 guard they fail and on the new guard they pass (`planning/reviews/spb-147-evidence/tests-on-old-guard.txt`: 2 of 3 fail; `tests-on-new-guard.txt`: 3/3). Each review round's test (rounds 1-15) was also run on the code before its fix and failed there (`review-*.txt`).
- AC2: in round 14 the reviewer re-checked every listed input against a Mendix repo: deny on the current tree, allow on 6ca099e (`review-14.txt`).
- AC3: round 15 (`review-15.txt`) found no NEW way past (worse than 1.10.0); its three OLD findings (brace lists, filename globs, GIT~1) are fixed with a test. Josh chose to stop after round 15; later findings go in their own tickets (SPB-171 already holds run-time-built git names).
- Suite: `planning/reviews/spb-147-evidence/suite-tests.txt`, 275/275.

Close-out (2026-11-05):
- Review: the fifteen fresh-context rounds are the cold review of this diff; the round-15 fixes (brace lists, file-name globs, GIT~1 in namesGitDir) have their test and the full suite (275/275) but no round of their own, by Josh's choice to stop there.
- Discovered: nothing new without a ticket. Round 15's out-of-reach cases (cscript, a textconv program written to PATH) added to SPB-171.
- Invalidated: none. SPB-131 (refuse command-line model writes and writes into the checkout) is separate: it covers mxcli and file writes, not git.
- Deferrable: ready SPB-164 and SPB-169 are unaffected.
- Assumptions: no decision records exist yet.
- Pages: research-notes.md (+ .html) has the SPB-147 entry; studio-pro-authoring's unattended-run.md says to use git -C rather than cd from the checkout. README already describes the allow-list.
