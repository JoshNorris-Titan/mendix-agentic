---
id: SPB-111
title: General instructions come from the suite as a short core at session start
type: story
status: done
priority: P1
epic: SPB-097
estimate: M
assignee: josh
labels: []
depends_on: [SPB-100]
requested_by: 
---

# SPB-111 — General instructions come from the suite as a short core at session start

## Context

Josh chose (SPB-099 section 5) that a project's general instructions come from the suite, not from a
copy in its instructions file: a short core injected at session start, the longer sections in the suite
skills that cover them. Claude Code cuts session-start text above 10,000 characters to a preview without
saying so; the starter's copied sections are 10,297 characters (SPB-099 Notes). Decided in SPB-099 (2026-11-03); the record is `reviews/spb-099-proposal.html` and SPB-099's Notes.

## Acceptance criteria

- [x] The suite's core instructions are injected at session start and stay under 5,000 characters, enforced by a test
- [x] Each longer section (authoring, model, theme, mirror, environments, gates) is in the matching suite skill
- [x] The starter writes only project sections into a new app's instructions file
- [x] Brookfield's and Ameristar's instruction files are cut back to their project sections, shown on a proof copy first

## Notes


From SPB-109 (2026-11-03, suite 1.5.0): `plugins/mendix-agentic/core.md` exists with two sections, which rules win and the safety floor. `test/settings.test.mjs` holds it under 5,000 characters and checks it names both floor exceptions. This ticket injects it at session start and adds the rest of the core. Session start (`hooks/session-start.mjs`) already prints the project's step order and any floor exception in effect (`sessionNotes` in `lib/settings.mjs`). Keep those lines when the core is injected beside them.

**Gate 1 approved (Josh, 2026-11-03), both as recommended** (`reviews/spb-111-gate-1.html`):
1. The starter's house style (model, security, runtime patterns, screens and styling) goes in the suite
   as its own chapter, applied only to projects marked starter-style by a new setting the starter
   writes for every new app; session start names it there.
2. Brookfield's and Ameristar's real instruction files are cut back in their move onto the suite
   (SPB-102), from the copies approved here. This ticket cuts proof copies only: both still load
   suite 1.1.0, which doesn't inject the core.

**Evidence (2026-11-03, mendix-agentic 1.7.0, mendix-starter 1.2.0).** Page: `reviews/spb-111-evidence.html`; files in `reviews/spb-111-evidence/`.
1. `core.md` is 4,443 characters; `hooks/session-start.mjs` prints it whole, then the project's lines, under 9,500 in all (startup, resume, clear, compact). `test/core.test.mjs` (14 tests) holds the size and sections; full suite 173/173 (`suite-tests.txt`). Real outputs: Titan Time 4,704, Ameristar 4,653 characters. A headless `claude -p --plugin-dir plugins/mendix-agentic` session in a scratch workspace quoted the core's third heading, the house-style line and the project's Core 905 rule (`headless-session.txt`).
2. Homes: core (golden rules, gates, working style); `studio-pro-authoring/reference/starter-house-style.md` (model, security, runtime, screens; new setting `conventions: "starter"`); `gate-3-mirror` (fast lane, own repo); `release-runbook` (standing environment rules). Tested; a test also fails on any file left pointing at the old workspace manual.
3. Starter template 12,885 -> 949 characters, project sections only; its settings template sets `conventions: "starter"`.
4. Proof copies: Brookfield 12,863 -> 1,154, Ameristar 12,801 -> 1,369 (`*-before.md` / `*-after.md`). Approved by Josh 2026-11-03 ("approved, finish it"); the real files are SPB-102's.
- Fresh-context review (subagent, no session context): 11 findings (1 high, 4 medium, 6 low), all fixed and listed on the evidence page. High: `/clear` sessions got no core (matcher lacked `clear`).

**Close-out (2026-11-03).** Discovered: suite 1.5.0 to 1.7.0 and starter 1.0.3 to 1.2.0 are on main but unreleased (`release` and the tags stop at 1.4.0 / 1.0.2), so filed SPB-127 (ready, P1); SPB-102 now depends on it and stays backlog, with a note to trim Titan Time's and WebCoQuote's files where they duplicate the core. Invalidated: none. Deferred: none. Decision records: none exist (`planning/decisions/`).
