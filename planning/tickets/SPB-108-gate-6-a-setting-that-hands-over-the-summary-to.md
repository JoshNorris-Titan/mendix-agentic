---
id: SPB-108
title: Gate 6 — a setting that hands over the summary to paste instead of posting it to Jira
type: story
status: in-progress
priority: P2
epic: 
estimate: S
assignee: josh
labels: [gate-6, jira, settings]
depends_on: []
requested_by: WebCoQuote
---

# SPB-108 — Gate 6 — a setting that hands over the summary to paste instead of posting it to Jira

## Context

`gate-6-summary` posts the approved summary to Jira whenever `jira.site` and `jira.project` are
set. A project can need `jira` for other things (`next-task`'s list-mine mode, reading tickets at
Gate 1) while its rule is that Claude never posts to the board. WebCoQuote is that project (Josh,
2026-11-19): today only a line in its `CLAUDE.md` stops the post, and a rule file is the weakest
place for a hard "never".

## Acceptance criteria

- [ ] A setting (proposed `jira.postComments`, default `true`) is read by `lib/settings.mjs` and listed in the README settings table
- [ ] With it `false`, `gate-6-summary` gives the approved text in a fenced block to paste and makes no Jira write
- [ ] With it `false`, a Jira comment write (`addCommentToJiraIssue`) is refused by a hook, not only by the skill text
- [ ] `next-task` and Jira reads still work with it `false`
- [ ] WebCoQuote sets it, and the Gate 6 paragraph comes out of its `CLAUDE.md`

## Notes

Raised while bringing WebCoQuote in line with the suite, 2026-12-10.
