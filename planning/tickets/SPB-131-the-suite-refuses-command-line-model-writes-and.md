---
id: SPB-131
title: The suite refuses command-line model writes and writes into the checkout, with a project allow list
type: story
status: in-review
priority: P2
epic: SPB-097
estimate: S
assignee: josh
labels: []
depends_on: [SPB-112]
requested_by: 
---

# SPB-131 — The suite refuses command-line model writes and writes into the checkout, with a project allow list

## Context

Split from SPB-112's sort (rows lt9, rp5). The lint toolkit says every mxcli write form is blocked, but that block is the projects' own guard-exec.sh hook; the suite has none, so it's false in suite-only projects. Nothing stops a Bash or PowerShell write into the checkout; Titan Time edits theme files there on purpose, so it needs an allowed-paths setting.

## Acceptance criteria

- [x] mxcli model writes are refused from Bash and PowerShell (exec, rename, init, new, add-tool, test, widget init/docs/extract, fmt -w, diag --fix, tui, docker, the REPL, -c with any non-read statement, wrappers); help and reads pass
- [x] mx.exe only reads (check, show-*, dump-mpr, analyze-mpr, diff, export-*, create-*-package)
- [x] Ordinary shell writes into the checkout are refused (redirections incl. groups, file commands, cmdlets, cmd, .NET calls, nested shells incl. stdin scripts, xargs/find -exec, links that exist, removing the checkout)
- [x] checkoutWrites.allowedPaths lets writes into listed folders only, never mxcli
- [x] Reads of the checkout and writes elsewhere (mirror, temp, scratch, workspace-root clean-ups) pass
- [x] Covers everything Titan Time's guard-exec.sh refused
- [x] On the safety floor, blocks on hook failure, documented as stopping honest mistakes - not a sandbox - with its known gaps

## Notes

Evidence 2026-11-05: merged 3b96b69 (8d2c242, aa66baf, 1ef3388, 1704704, 2774e2f). Three fresh-context reviews; every high/medium finding fixed (MDL string/comment scan, PowerShell variables/splatting, groups, run-time-built paths - remove refused when cwd holds the checkout, write only when inside it or named - nested shells, .NET calls, more writers, xargs cwd, find reach). guard-exec.test.mjs 14/14; full suite 302/302 (planning/reviews/spb-131-evidence/full-suite.txt). parity.txt: all 8 commands Titan's guard refuses are refused. probe4.txt vs real Titan Time: 4 misses = 2 documented link-made-in-same-command gaps, `git -C main checkout` (guard-git's job), and a find -newer -exec rm that really reaches the checkout (kept refused). ev3.txt: real hook process matches. Known gaps documented (README, hook header, research notes): link made earlier in the same command, a script file's own writes, Write/Edit. Remaining: release; projects set allowedPaths (TT: theme/web, themesource/titan_theme/web, .claude/lint-rules, .claude/agent-memory, docs, tools; WQ local: .claude/lint-rules).
