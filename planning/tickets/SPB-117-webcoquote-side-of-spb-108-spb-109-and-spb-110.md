---
id: SPB-117
title: WebCoQuote side of SPB-108, SPB-109 and SPB-110
type: chore
status: backlog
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

- [ ] WebCoQuote's `.claude/mendix-project.json` sets `"jira": { "postComments": false }` (SPB-108)
- [ ] The Gate 6 paragraph, the Gate 4 re-run rule (SPB-109) and the Gate 4 demo start-screens rule (SPB-110) come out of WebCoQuote's `CLAUDE.md`
- [ ] Nothing is committed in WebCoQuote; the changed files are listed in Notes

## Notes
