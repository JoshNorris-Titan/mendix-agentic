---
id: SPB-108
title: Gate 6 — a setting that hands over the summary to paste instead of posting it to Jira
type: story
status: done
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

- [x] A setting (proposed `jira.postComments`, default `true`) is read by `lib/settings.mjs` and listed in the README settings table
- [x] With it `false`, `gate-6-summary` gives the approved text in a fenced block to paste and makes no Jira write
- [x] With it `false`, a Jira comment write (`addCommentToJiraIssue`) is refused by a hook, not only by the skill text
- [x] `next-task` and Jira reads still work with it `false`
- Moved to SPB-117: WebCoQuote sets it, and the Gate 6 paragraph comes out of its `CLAUDE.md` (laptop)

## Notes

- Raised while bringing WebCoQuote in line with the suite, 2026-12-10.
- Evidence (criterion 1): plugins/mendix-agentic/lib/settings.mjs:129 `"jira.postComments": { value: true, kind: "boolean", wrongIs: false }`; README.md:125 settings row.
- Evidence (criterion 2): skills/gate-6-summary/SKILL.md:68-70: with `jira.postComments: false`, the approved text in a fenced block to paste (opening with `AI Generated Summary`), no comment, edit, transition or worklog.
- Evidence (criteria 3, 4): `planning/reviews/spb-108-evidence/round3-probe-hook2.txt` (outward-wording hook, postComments=false): addCommentToJiraIssue, jira_add_comment, edit/update/upsert comment tools and others "deny"; getJiraIssue, searchJiraIssuesUsingJql, getJiraIssueComments and other reads "allow"; unset: all allow. `round3-tests.txt` 36/36; `hook-crafted-input.txt`. The orchestrator re-ran reviewer A's probes: all comment writes deny, reads allow. Jira was proven by refusals only; nothing was posted.
- Released: CHANGELOG 2.27.0 "Jira (SPB-108)" and "What a project must do" (WebCoQuote should set it). Shipped in mendix-agentic 2.27.0 (tag `mendix-agentic--v2.27.0` = 67face0 = `release`; `git ls-remote origin refs/heads/release` gives 67face0 on 2026-12-11). Full suite on main c203baf: 776 tests, 770 pass, 0 fail, 6 skipped (`planning/reviews/release-2.27.0/full-suite-main.txt`). Every diff was reviewed by fresh no-context reviewers and their findings fixed (`planning/reviews/orchestration-2026-12-10.md`).
- Split (2026-12-11): WebCoQuote is on the laptop, which this session couldn't reach: SPB-117.
