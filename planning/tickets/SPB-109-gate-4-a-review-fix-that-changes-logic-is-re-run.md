---
id: SPB-109
title: Gate 4 — a review fix that changes logic is re-run in the app before it counts as fixed
type: story
status: done
priority: P2
epic: 
estimate: S
assignee: josh
labels: [gate-4, review]
depends_on: []
requested_by: WebCoQuote
---

# SPB-109 — Gate 4 — a review fix that changes logic is re-run in the app before it counts as fixed

## Context

At Gate 4 a fix counts as done once its documents pass the error check. In WebCoQuote
(rfq-waiting-status, 2026-12-02) a review fix passed the error check but broke the RFQ send; only
the screen demo caught it. A clean error check says the model compiles, not that the path still
works. WebCoQuote carries this as its own Gate 4 rule; it holds for every project that may run the
app.

## Acceptance criteria

- [x] `gate-4-review` says a fix that changes logic (a microflow, nanoflow, expression, rule or data source; not wording or styling) is not fixed until the app has been saved, restarted and the path it touches clicked through
- [x] The verdict for such a finding names the path run and what was seen
- [x] Where Claude can't run the app (`allowRunApp` off), the finding is reported as fixed but not re-run, and the clicks go to Josh's list at Gate 5
- Moved to SPB-117: the rule comes out of WebCoQuote's `CLAUDE.md` (laptop)

## Notes

- Raised while bringing WebCoQuote in line with the suite, 2026-12-10.
- Evidence (criterion 1): plugins/mendix-agentic/skills/gate-4-review/SKILL.md:74 "A fix that changes logic is re-run in the app before it counts as fixed"; rules/logic-or-wording.md says what counts as logic.
- Evidence (criterion 2): gate-4-review/SKILL.md:82 verdict form `fixed, re-run: <path, as which role> — <what the app did>`.
- Evidence (criterion 3): gate-4-review/SKILL.md:83-84 "fixed, not re-run" with the clicks, which go to Gate 5's `NOT RE-RUN` line (gate-5-prove/SKILL.md:251). Diffs `planning/reviews/SPB-109-evidence/commit.diff`, `round2-commit.diff`; `round2-reviewer-tests.txt` 1/1. Merged 8943a6e (main full suite 703/697/0/6).
- Released: CHANGELOG 2.27.0 "Gates 4 and 5, every session (SPB-109, SPB-110)". Shipped in mendix-agentic 2.27.0 (tag `mendix-agentic--v2.27.0` = 67face0 = `release`; `git ls-remote origin refs/heads/release` gives 67face0 on 2026-12-11). Full suite on main c203baf: 776 tests, 770 pass, 0 fail, 6 skipped (`planning/reviews/release-2.27.0/full-suite-main.txt`). Every diff was reviewed by fresh no-context reviewers and their findings fixed (`planning/reviews/orchestration-2026-12-10.md`).
- Split (2026-12-11): the WebCoQuote CLAUDE.md edit is laptop work: SPB-117.
