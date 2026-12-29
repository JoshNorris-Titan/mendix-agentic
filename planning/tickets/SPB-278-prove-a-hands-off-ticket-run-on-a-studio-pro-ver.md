---
id: SPB-278
title: Prove a hands-off ticket run on a Studio Pro version
type: story
status: done
priority: P2
epic: SPB-253
estimate: L
assignee: josh
labels: [versions]
depends_on: [SPB-256]
requested_by: 
---

# SPB-278 — Prove a hands-off ticket run on a Studio Pro version

## Context

Split out of SPB-256 with Josh's approval, 2026-12-23. A whole ticket from the plan to a pushed ticket branch with nobody watching is the longest test of a version and uses Claude usage each time. Hands-off work stays off on a version until it passes.

## Acceptance criteria

- [x] One command runs a small ticket with no person on a version's test app, from the plan to a pushed ticket branch, and says pass or fail with what stopped it.
- [x] It passes on 11.12.2, 11.12.6 and 11.17.0, where hands-off runs are already proven.
- [x] A run that stops part way is a fail, never a pass, and leaves the test app and its remote as they were.
- [x] It refuses a real project.

## Notes

- SPB-257 to SPB-261 each need this run before hands-off goes on for their versions. Their everyday runs (SPB-256) don't wait for it.

**Closed 2026-12-26, released in suite 3.6.0.** Each diff was reviewed by an agent with no context, and the criteria matched to the evidence by another:
  1. prove-hands-off.mjs <version> took a small ticket from plan to pushed branch and printed pass, or fail with the reason, on all 16 versions. planning/reviews/version-runs/<version>-hands-off.md; a fail: planning/reviews/spb-278-evidence/stopped/session.md
  2. Pass on 11.12.2, 11.12.6 and 11.17.0, each with only the ticket's 3 files pushed. planning/reviews/version-runs/11.12.2-, 11.12.6- and 11.17.0-hands-off.md; 11.12.2 again on release code in planning/reviews/release-3.6.0-evidence/
  3. Session killed, and the command killed: both read fail; app, branches and remote 'exactly as before: true' (after --restore for a killed command). planning/reviews/spb-278-evidence/stopped/stopped.log, review-2/11.12.6-8a07b975-killed-phase-c.log
  4. Test 'refused before anything is touched: no version, a project's name or folder, a version with no test app' passes; it takes only a version number and that version's throwaway app. planning/tools/prove-hands-off.test.mjs
