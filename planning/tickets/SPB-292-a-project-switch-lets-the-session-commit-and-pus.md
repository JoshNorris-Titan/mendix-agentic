---
id: SPB-292
title: Saying commit as you go once lets the session commit and push for the rest of it
type: task
status: done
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

- [x] Saying "commit as you go" once in a session lets the guard allow later vc.mjs commits there with no fresh ask and no message spent (Josh chose a session phrase over a project setting at Gate 1).
- [x] Commit only: push, pull, switch and branch still need his ask; a commit needing a combine is refused (the pass carries no combine); subagents and hands-off runs never get it.
- [x] Only a plain request typed by Josh in this session grants it (not a question, mention, quote, qualifier, another agent, reminder or compaction summary); any later hold on a commit or push ends it; holds in his latest message win for that turn.
- [x] Tests for each case above; all suite tests green; core.md, version-control SKILL, README, settings floor text, CHANGELOG, research notes (+ .html) updated.
- [x] WebCoQuote's own commit rule removed from its CLAUDE.md (Josh, 2026-11-16).
- [x] Shipped as mendix-agentic 2.3.0 and every project upgraded (WebCoQuote, Titan Time, DataConnect working tree only; Brookfield, Ameristar commit and push; Purchasing per its rules).

## Notes

Gate 1 approved 2026-11-16 (planning/reviews/spb-291-292-gate-1.html): Q1 session phrase, no setting; Q2 every project including WebCoQuote, and drop WebCoQuote's own commit rule; Q3 server ahead: stop and ask.

### Evidence (2026-11-16)

- Release: mendix-agentic 2.3.0, commit 5da01c2 on main, `release` moved to it, tag mendix-agentic--v2.3.0 pushed.
- Tests: 484/484 suite, 8/8 starter (Git Bash), `planning/reviews/spb-291-292-evidence/suite-tests.txt`.
- Reviews, fresh and with no context, two rounds. Round 1: 10 findings. Fixed: a mention or quote could grant; a qualifier in the grant's own sentence was ignored; "stop pushing" and others didn't end the grant; "uncommitted" holds were missed; a Commit window closed with no commit (Josh's Cancel) gave the ask back; push ignored a rebase left open; commit didn't check the server; the branch target was dropped under the grant; transcript entries from another session counted. Round 2: 7 findings. Fixed: "commit as you go, don't push" granted; a regression that refused plain asks like "commit it, it's not urgent"; "stop", "hang on", "not now" didn't hold; "I said: commit as you go" granted; a timeout or open window could give the ask back; the docs now say a polite question grants. Left: vc.mjs's give-back is tested by the rule (`untouched`) plus checks on the source text at each call site, not by running vc.mjs against Studio Pro (it needs a real Studio Pro).
- Rollout, one at a time, all six on 2.3.0 (`rollout.txt`): Titan Time, WebCoQuote, DataConnect, Purchasing working tree only (the last three aren't git repos); Brookfield bf63b1e and Ameristar 4732eb7 committed and pushed.
- Live check: the installed 2.3.0 guard run on a copy of Titan Time's real transcript (session 9b52a2b7…) with extra lines, `planning/reviews/spb-291-292-evidence/live-guard-titan-time.txt`: no grant + "okay, go on with TT-822" refused; "commit as you go" then the same allowed; a push refused under the grant; "hang on, let me look" and "stop pushing anything" refused.
- WebCoQuote's own commit rule removed from its CLAUDE.md (`webcoquote-claude-md.diff`); its confidentiality rules (nothing agentic committed, outward wording) kept.
- Josh approved the evidence page (2026-11-16) and chose to reword the four projects commit lines: DataConnect and Purchasing CLAUDE.md now say Josh commits unless he has said "commit as you go" (working tree; not git repos); Brookfield 2b98dff and Ameristar 3e3abcd, committed and pushed.
