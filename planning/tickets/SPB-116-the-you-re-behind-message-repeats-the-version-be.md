---
id: SPB-116
title: "The 'you're behind' message repeats the version before every item"
type: bug
status: done
priority: P3
epic: SPB-097
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-116 — The 'you're behind' message repeats the version before every item

## Context

Found proving SPB-101 (2026-11-03). The session-start summary reads 'New: 1.1.0: Projects stay on...; 1.1.0: Upgrading is one step:; 1.1.0: What a project must do:; 1.1.0: and 1 more.' It should name each version once, drop the trailing colon of a bold lead, and not prefix 'and N more' with a version. Its release (mendix-agentic 1.1.1) is also the first real end-to-end proof of the message: Brookfield and Ameristar Orion X are on 1.1.0, so their next session starts after it should announce 1.1.1. Record that as evidence here.

## Acceptance criteria

- [x] Each version is named once in the 'you're behind' message
- [x] No version before 'and N more', and no trailing colon
- [x] Shown live on a project behind the newest release (Brookfield, Ameristar, Titan Time on 1.10.0 vs 1.18.0)

## Notes

Work 2026-11-05: merged 6e1d6e4 (58c8dcc + review fix 3978914). Message is now "New in 1.17.0: A; B; C; and 6 more. In 1.16.0: ...", at most 3 releases then "And N earlier releases."; headlines drop a closing colon but keep ?, ! and abbreviation periods. suite-version.test.mjs 18/18; output from the real changelog in planning/reviews/spb-116-evidence/behind-message-real-changelog.txt. Remaining: the live proof at a real session start after the wave-1 release.

Live proof 2026-11-05: Brookfield and Ameristar (both on 1.10.0) given the 1.18.0 session-start hook with GitHub's tags read fresh: "mendix-agentic: this project is on 1.10.0; 1.18.0 is out. New in 1.18.0: Shell writes into the checkout are now refused (SPB-131); Titan Time; WebCoQuote; and 22 more. In 1.17.0: Quick, after every mirror change; Background, at the mirror's approval; Nightly; and 6 more. In 1.16.0: ...; and 19 more. And 10 earlier releases. To move up, ask Claude to upgrade the suite." Each version once, no version before 'and N more', no trailing colon (planning/reviews/spb-116-evidence/live-brookfield.txt, live-ameristar.txt). The headline picks up project-name bullets ('Titan Time; WebCoQuote') - filed SPB-218.

Shipped in 1.18.0 (2026-11-05).
