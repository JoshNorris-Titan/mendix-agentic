---
id: SPB-193
title: Keep an automatic log of what failed in each project and use it
type: story
status: done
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

- [x] A failed or timed-out Studio Pro call, and a refusal by one of the suite's own hooks, is recorded without Claude having to remember to do it
- [x] Each entry has the time, the tool, the kind of document, the error in short form, the Studio Pro and suite versions, and the ticket if there is one; the same failure again raises a count instead of adding a line
- [x] Entries hold no passwords, tokens, app data or full documents, and a test proves it
- [x] The log lives in the workspace, outside the Mendix checkout, is ignored by git, and stays under a set size
- [x] Session start shows at most a few lines: the failures that keep coming back in this project, with the workaround where one is known
- [x] One command lists the most frequent failures for a project, so they can be turned into tickets or `tested-limits.md` entries
- [x] A problem with the log never blocks or noticeably slows a tool call
- [x] Proven on the throwaway app with a refused write, a timeout and a repeat of each
- [x] The docs, changelog and plugin tests cover it, and it ships as a plugin release

## Notes

- **Where it could hook in:** `hooks.json` already runs `after-tool.mjs` on `PostToolUseFailure` for most Studio Pro writes. Reads aren't covered there. Some failures come back as a normal answer with an error in the text, so `PostToolUse` has to be read too.
- **A timeout isn't a failure.** A write that times out can still land, so log it as its own kind.
- **Keep the log advisory.** It shouldn't change which route Claude takes by itself; a wrong lesson would then repeat in every session.
- Concord's format, for reference: Purchasing's git history, `git show 59f8d182^:.concord/journal/friction-index.jsonl` (fields include `tool`, `errorCode`, `dedupeKey`, `occurrenceCount`, `durationMs`). Concord's log was committed with the app; this one shouldn't be.
- We have no evidence of how much the log helped Concord. Purchasing used it for two weeks and its notes don't say.
- **Gate 1 approved by Josh, 2026-12-22** (`planning/reviews/spb-191-192-193-gate-1.html`). Order: 193, 191, 192, each its own release.

### Evidence (2026-12-22, suite 2.42.0, `planning/reviews/spb-193-evidence/`)

1. Recorded by itself: real Claude Code sessions on the throwaway logged Studio Pro refusals, timeouts and a guard's refusal with no instruction to (`session-*.txt`, `failures-list.txt`).
2. Fields and count: `failures.json` holds tool, kind of document, error, versions, first and last time; the refused create shows count 3 in 2 sessions. The ticket field is shown by test only (the throwaway's branch names none).
3. No secrets or app data: `test/failures.test.mjs` puts 20 values in 22 message shapes and none survives. Known limit: a value that is itself an ordinary error word stays (documented).
4. Where: `.claude/state/failures.json`, git-ignored on the throwaway (`git check-ignore`); 150 entries and 100 KB by test. On a workspace that is its own checkout (the throwaway) it sits inside the checkout, ignored, like all suite state.
5. Session start: `session-start.txt` shows the recurring failure with its workaround.
6. Command: `failures-list.txt`.
7. Never blocks: connection calls are logged by an async hook; a guard's refusal went from about 114 ms to about 125 ms. Tests hold the lock, corrupt the log and put a folder in its place: the refusal is unchanged.
8. Live on Studio Pro 11.12.6: refused create x3, refused update x2, timed-out read x2, guard refusal x2. The refused update's final entry comes from replaying that session's real answers through the released hook. The timeout used a delaying relay in front of Studio Pro; no timed-out write was tried. App files unchanged.
9. Shipped as 2.42.0 (d6449e2e; main, release and tag match). All 79 suite test files, the starter's and the tools' tests: 1276 passed, 0 failed, 6 skipped.

Reviews: two fresh no-context reviewers. Round 1 found refused updates on 11.12 weren't logged and names could be kept; round 2 found seven smaller gaps. All fixed with tests; the round 2 fixes had no third review.
