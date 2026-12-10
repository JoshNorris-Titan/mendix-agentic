---
id: SPB-083
title: require-approval hook blocks read-only shell reads of the plan in a hands-off run
type: bug
status: done
priority: P3
epic: 
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-083 — require-approval hook blocks read-only shell reads of the plan in a hands-off run

## Context

From SPB-076 (2026-12-09): in run AOX-1176 the hook blocked sed -n '1,200p' work/plans/AOX-1176.md and a cat chained with other commands (planning/reviews/spb-076-evidence/phase-C-tool-calls.txt:22,48); the session fell back to Read. A plain read of the plan shouldn't need approval. Compare SPB-059.

## Acceptance criteria

- [x] Plain reads of a plan pass the hook: `sed -n` ranges and patterns, `head`, `tail`, `cat`, `nl`, `cut`, `sort`, `grep` (incl. `"A\|B"`), `ls`/`cat`/`grep` with a glob, and PowerShell `gc`/`Select-Object`/`Measure-Object`/`Select-String`
- [x] Read-only chains pass (`&&`, `||`, `;`, pipes, `|| true`, `test`/`[`)
- [x] Anything that can write still counts as a write: escaped or expanded options, `$`, backticks, Bash backslashes, globs outside the plain readers, `#` comments, subshells, redirects, PowerShell splats and typographic quotes
- [x] Phase A's own `mkdir` of the plans folder and copy of the plan template still pass in a run
- [x] Tests cover the reads and the write probes; diff reviewed by a fresh no-context subagent; shipped in a release

## Notes

2026-12-10 (autonomous session wave 1):
- Code: 349c335, d10b187, d8b7de0 (hooks/require-approval.mjs, test/six-gates.test.mjs).
- Evidence: planning/reviews/spb-083-evidence/ (review-fixes/, final-review/final-normal.txt: the documented steps and globbed reads pass in run and hand sessions, before and after approval; final-forge-run.txt).
- Reviews: three no-context rounds, shared with SPB-059; orchestrator re-ran the harness on the final code.
- Still blocked on purpose (documented): awk, `node -e` reads, `find -name` with an unquoted glob, PowerShell `(gc).Count` and `Where-Object`.
- Released in mendix-agentic 2.25.0 / mendix-starter 2.2.0 (commit 3f71bef; main, `release` and both tags at 3f71bef, checked with git ls-remote). Main after all merges: suite 680/686 pass, 0 fail, 6 skipped; starter 12/12.
