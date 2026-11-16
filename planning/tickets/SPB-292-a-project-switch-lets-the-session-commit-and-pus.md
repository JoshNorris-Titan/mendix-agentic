---
id: SPB-292
title: A project switch lets the session commit and push without Josh asking each time
type: task
status: in-progress
priority: P1
epic: SPB-097
estimate: M
assignee: josh
labels: [suite, git]
depends_on: []
requested_by: 
---

# SPB-292 — A project switch lets the session commit and push without Josh asking each time

## Context

Josh 2026-11-16 in Titan Time: after a ticket passes review he shouldn't have to type 'commit and push TT-xxx' for each one. Today guard-vc (SPB-240/245) allows vc.mjs commit only when his latest typed message asks for it, once per message, with no setting to turn that off. 2.2.0 (SPB-286) loosened six destructive git commands, not commit/push. WebCoQuote never gets this (memory: commits only on Josh's explicit word).

## Acceptance criteria

- [ ] Saying "commit as you go" once in a session lets the guard allow later vc.mjs commits there with no fresh ask and no message spent (Josh chose a session phrase over a project setting at Gate 1).
- [ ] Commit only: push, pull, switch and branch still need his ask; a commit needing a combine is refused (the pass carries no combine); subagents and hands-off runs never get it.
- [ ] Only a plain request typed by Josh in this session grants it (not a question, mention, quote, qualifier, another agent, reminder or compaction summary); any later hold on a commit or push ends it; holds in his latest message win for that turn.
- [ ] Tests for each case above; all suite tests green; core.md, version-control SKILL, README, settings floor text, CHANGELOG, research notes (+ .html) updated.
- [ ] WebCoQuote's own commit rule removed from its CLAUDE.md (Josh, 2026-11-16).
- [ ] Shipped as mendix-agentic 2.3.0 and every project upgraded (WebCoQuote, Titan Time, DataConnect working tree only; Brookfield, Ameristar commit and push; Purchasing per its rules).

## Notes

Gate 1 approved 2026-11-16 (planning/reviews/spb-291-292-gate-1.html): Q1 session phrase, no setting; Q2 every project including WebCoQuote, and drop WebCoQuote's own commit rule; Q3 server ahead: stop and ask.
