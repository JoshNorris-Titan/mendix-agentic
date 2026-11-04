---
id: SPB-106
title: Give the suite its own Gate 1 and port the ticket-flow additions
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

# SPB-106 — Give the suite its own Gate 1 and port the ticket-flow additions

## Context

Josh chose (SPB-098 question 2) that the suite carries its own Gate 1 instead of relying on his
personal `gate-1` skill, so a project gets the whole workflow from the suite. His personal skill stays for
his non-Mendix repos; the two must not drift apart silently, so each says which is the source.
Also the ticket-flow practices he chose to port. Approved on `reviews/spb-098-sort.html` (SPB-098, 2026-11-03); the ids are that page's. Where each practice lives today is in SPB-098's Notes and the project files named there.

## Acceptance criteria

- [x] The suite has its own Gate 1, and its workflow no longer depends on the personal skill
- [x] The relationship to the personal `gate-1` skill is written down in both, so a change to one is carried to the other
- [x] t1 Pick up the next Jira ticket in board order and start Gate 1, plus a read-only list of Josh's tickets by status; the board comes from project settings
- [x] t2 The bug disagreement rule: one hypothesis with evidence, what would disprove it, a confidence; the next one comes from what Josh ruled out
- [x] t3 A project setting limits outward-facing wording (no mention of the mirror or Claude beyond a required label)
- [x] t4 Commit messages carry the ticket key
- [x] Each is shown working on the throwaway app or a proof copy, with the evidence in Notes

## Notes

Gate 1 approved 2026-11-03 (`reviews/spb-106-gate-1.html`), with the recommendations: the suite's Gate 1 is the original, the personal `gate-1` keeps the same core wording and says to change the suite first, and a suite test compares the two when the personal copy is on the machine; the summary goes in the chat by default, with a project setting for a local page with questions; outward-wording limits are a project list checked automatically (a ticket comment or hands-off commit with a forbidden word is refused); Gate 7 hands Josh the commit message with the ticket key first, and the pre-commit check warns about commits on the ticket branch missing it. t1 is proven read-only against Titan Time's real board (the throwaway has none).

**Built (2026-11-03), mendix-agentic 1.4.0 and mendix-starter 1.0.2, not yet released.** Branch `spb-106-gate-1-and-ticket-flow` in the mendix-agentic repo: 7c93286 (the change), 66f3c31 (fixes from a fresh-context review). Local only: not merged, tagged or pushed. 130/130 tests pass (`node --test plugins/mendix-agentic/test/*.test.mjs plugins/mendix-starter/test/*.test.mjs`, 14 new). New: skills `gate-1-understand`, `next-ticket`, `my-tickets`; hooks `outward-wording` (+ `outward.mjs`); script `pre-commit-check/scripts/commit-keys.mjs`; tests `gate-1-core`, `ticket-flow`; settings `gate1.output`, `jira.server`, `jira.cloudId`, `jira.todo`, `outward.forbid`, `outward.label`. Changed: Gate 2 (bug hypothesis rounds) and its plan template, Gate 7 (commit message with the key; wording limits; Josh's note never reworded), pre-commit-check step K, the hands-off `commit.mjs` (refuses a title, or the git route's added line, with a forbidden word), `run.md`, README, CHANGELOG, `docs/starter-decisions.md`; starter's workspace template points at the suite's Gate 1. Outside the repo: `~/.claude/skills/gate-1/SKILL.md` now carries the marked core and names the suite's copy as the original (the merger and personal account folders link to it). Research notes updated.

Review (fresh agent, no context): 0 blockers, 5 should-fix, 5 nits; all 10 fixed. Notable: the git route's extra commit line wasn't checked; "AI" matched "Air" (now whole words, `word*` for any ending); Gate 7 could have reworded Josh's verbatim note; `statusCategory = "To Do"` includes Backlog (now `jira.todo`); a project file that doesn't parse let posts through (now refused).

Evidence (files in `reviews/spb-106-evidence/`, runner `run-proof.mjs`; proof workspace `C:/Users/Josh/Mendix/spb-106-proof` on the throwaway, 11.12.6, port 7796, reading Titan Time's Jira board read-only):
- **Gate 1:** live, `next-ticket` handed TT-801 to `mendix-agentic:gate-1-understand`: feature, plain-language result, "where my reading has moved", open questions with recommendations, stopped (`t1-next-ticket-gate1b.txt`). With `gate1.output: "page"` a session wrote and opened `work/gate-1/item-open-count.html` with preselected recommendations, "Not sure, ticket it", a notes box and Copy answers (`gate1-page.txt`, copy of the page beside it). The workflow names no personal skill: the starter template and `run.md` point at the suite's Gate 1.
- **Relationship written in both:** suite skill says it is the original; personal skill says it is a copy and to change the suite first. `gate-1-core.test.mjs` compared the real personal copy (not skipped) and goes red on a one-word change.
- **t1:** `my-tickets` listed Josh's 3 TT tickets by status from the board in settings (`t1-my-tickets.txt`). `next-ticket` queried `... statusCategory = "To Do" ORDER BY Rank ASC`, took TT-728 (first by rank though lowest priority: not re-sorted), found it marked on hold and asked instead of starting or skipping (`t1-next-ticket.txt`); TT-801 is labelled Blocked and it asked again (`t1-next-ticket-gate1.txt`). Only read tools were called in all four sessions; no transition, assign or comment.
- **t2:** live on `ZZ_SPB105.Item_Overview`: round 1 opened Approach with one hypothesis, quoted live-model evidence, what would disprove it, confidence medium. After Josh-style disagreement, round 2 said what it ruled out, ruled out a second route with new reads, built the next hypothesis from what was left, and logged the rejected one with the reason; no fix tried (`t2-bug-round1.txt`, `t2-bug-round2.txt`). Both hypotheses were wrong (the real cause is the grid styling strip the authoring guide records): filed SPB-122.
- **t3:** live with the proof workspace's WebCoQuote-style `outward.forbid` and a local stand-in ticket server (`stub-atlassian.mjs`, posts nothing): the comment with "Ported", "mirror", "Claude" was refused by the hook before the server saw it; the clean one went through; the stand-in's log holds only the clean one (`t3-outward-live.txt`, `stub-atlassian-posted.log`). Unit tests cover any server name, reads passing, no-list passing, the label exemption and a project file that doesn't parse. **Not shown live:** the hands-off `commit.mjs` refusal (it needs a full hands-off run to reach that line).
- **t4:** `commit-keys.mjs` on real history (`t4-commit-keys.txt`): Titan Time and WebCoQuote checkouts are on main, so "can't tell" (exit 2); the throwaway's `ticket/SPB-R06` (a real hands-off commit) "all 1 commit(s) carry SPB-R06" (exit 0), and with a wrong key the commit is listed MISSING (exit 1). Gate 7's commit-message hand-off is an instruction; **not shown live** through a full Gate 7.

Josh approved on `reviews/spb-106-evidence.html` (2026-11-03), with the recommendations: release both; the two parts not shown live (the hands-off commit refusal, Gate 7's commit message) are accepted and checked on their first real use (SPB-123).

**Released 2026-11-03:** mendix-agentic 1.4.0 and mendix-starter 1.0.2. `main`, `release` and tags `mendix-agentic--v1.4.0` and `mendix-starter--v1.0.2` all at 66f3c31 on GitHub (`git ls-remote` confirmed); 130/130 tests before the push (fast-forward from 40c69dd). Brookfield and Ameristar hear about it at session start and stay where they are until upgraded.
