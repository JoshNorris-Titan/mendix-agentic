---
id: SPB-193
title: Keep an automatic log of what failed in each project and use it
type: story
status: in-progress
priority: P3
epic: 
estimate: M
assignee: josh
labels: [hooks, concord-ideas]
depends_on: []
requested_by: 
---

# SPB-193 — Keep an automatic log of what failed in each project and use it

## Context

Josh asked for this on 2026-12-17 after comparing the suite with Concord (Mendix's Studio Pro add-on for coding agents). Concord kept a log in each project of every tool call that failed, with the tool, the error, how long it took and how often the same failure had come up. Its instructions told the agent it learns the best route per project from this.

The suite's knowledge of what fails is written by hand: `tested-limits.md` for the suite, plan files and handoffs for a ticket. A failure one session hits and works around is lost unless someone writes it down, so the next session can spend time on it again. A log would also show which failures keep happening across projects and deserve a fix in the suite.

## Acceptance criteria

- [ ] A failed or timed-out Studio Pro call, and a refusal by one of the suite's own hooks, is recorded without Claude having to remember to do it
- [ ] Each entry has the time, the tool, the kind of document, the error in short form, the Studio Pro and suite versions, and the ticket if there is one; the same failure again raises a count instead of adding a line
- [ ] Entries hold no passwords, tokens, app data or full documents, and a test proves it
- [ ] The log lives in the workspace, outside the Mendix checkout, is ignored by git, and stays under a set size
- [ ] Session start shows at most a few lines: the failures that keep coming back in this project, with the workaround where one is known
- [ ] One command lists the most frequent failures for a project, so they can be turned into tickets or `tested-limits.md` entries
- [ ] A problem with the log never blocks or noticeably slows a tool call
- [ ] Proven on the throwaway app with a refused write, a timeout and a repeat of each
- [ ] The docs, changelog and plugin tests cover it, and it ships as a plugin release

## Notes

- **Where it could hook in:** `hooks.json` already runs `after-tool.mjs` on `PostToolUseFailure` for most Studio Pro writes. Reads aren't covered there. Some failures come back as a normal answer with an error in the text, so `PostToolUse` has to be read too.
- **A timeout isn't a failure.** A write that times out can still land, so log it as its own kind.
- **Keep the log advisory.** It shouldn't change which route Claude takes by itself; a wrong lesson would then repeat in every session.
- Concord's format, for reference: Purchasing's git history, `git show 59f8d182^:.concord/journal/friction-index.jsonl` (fields include `tool`, `errorCode`, `dedupeKey`, `occurrenceCount`, `durationMs`). Concord's log was committed with the app; this one shouldn't be.
- We have no evidence of how much the log helped Concord. Purchasing used it for two weeks and its notes don't say.
- **Gate 1 approved by Josh, 2026-12-22** (`planning/reviews/spb-191-192-193-gate-1.html`). Order: 193, 191, 192, each its own release.
