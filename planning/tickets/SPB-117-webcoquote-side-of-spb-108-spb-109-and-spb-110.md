---
id: SPB-117
title: WebCoQuote side of SPB-108, SPB-109 and SPB-110
type: chore
status: done
priority: P2
epic: 
estimate: 
assignee: josh
labels: [laptop, webcoquote]
depends_on: []
requested_by: 
---

# SPB-117 — WebCoQuote side of SPB-108, SPB-109 and SPB-110

## Context

Split from SPB-108, SPB-109 and SPB-110 (released in 2.27.0). WebCoQuote is on the laptop, which this studio-box session couldn't reach. Its tooling is never committed and never named outward: the edits stay in its working tree uncommitted, with every file listed for Josh.

## Acceptance criteria

- [x] WebCoQuote's `.claude/mendix-project.json` sets `"jira": { "postComments": false }` (SPB-108)
- [x] The Gate 6 paragraph, the Gate 4 re-run rule (SPB-109) and the Gate 4 demo start-screens rule (SPB-110) come out of WebCoQuote's `CLAUDE.md`
- [x] Nothing is committed in WebCoQuote; the changed files are listed in Notes

## Notes
- 2026-12-11 (from studio-box over SSH): added `"postComments": false` as the first key of WebCoQuote's `jira` block in `.claude/mendix-project.json` (nothing else changed; backup C:\Users\Josh\Mendix\_sb-backups\WebCoQuote-20261211-134435).
- 2026-12-11: WebCoQuote is on suite **2.25.0**, which doesn't read `jira.postComments` and has no SPB-109/110 Gate 4 rules. Removing its CLAUDE.md Gate 4 and Gate 6 sections now would drop the no-Jira-comments rule, so they were taken out and then **restored** from the backup (hash identical). Criterion 2 waits until WebCoQuote takes 2.27.0 or later; then remove lines `### Gate 4` through the Gate 6 paragraph (15 lines, just above `## Next-task list`).
- Files changed in WebCoQuote so far: `.claude/mendix-project.json` only. Nothing committed (the workspace folder isn't a git repository).
- 2026-12-18 (wave 3, laptop over SSH): WebCoQuote is on suite 2.34.2 (>= 2.27.0), so CLAUDE.md lines `### Gate 4` through the Gate 6 paragraph (15 lines) were removed; `postComments` still false. Backup `C:\Users\Josh\Mendix\_sb-backups\WebCoQuote-20261218-085031\CLAUDE.md`. Files changed in total: `.claude/mendix-project.json` (2026-12-11) and `CLAUDE.md`. No git command run (`planning/reviews/SPB-117-evidence/laptop.txt`).
- 2026-12-18 close-out: discovered work filed as SPB-216 to SPB-221; nothing invalidated or deferred; no decision records.
