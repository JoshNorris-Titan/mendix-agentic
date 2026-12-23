---
id: SPB-268
title: cloud-environment — settings, start and stop, scaling and webhooks
type: story
status: done
priority: P2
epic: SPB-263
estimate: M
assignee: josh
labels: []
depends_on: [SPB-265]
requested_by: 
---

# SPB-268 — cloud-environment — settings, start and stop, scaling and webhooks

## Context

Constants, scheduled events and runtime settings are changed by hand in the Portal, and the project's environment register then has to be updated to match.

## Acceptance criteria

- [x] Changes constants, scheduled events and runtime settings, showing old and new values with secrets masked
- [x] Says that a settings change needs a restart, and doesn't restart unasked
- [x] Starts, stops, scales and tags an environment, and manages webhooks
- [x] A change to one setting leaves the others as they were, checked by reading back
- [x] After a change it names the lines of the environment register to update, and Claude updates them (Titan Time has no register, so that is tried against a pretend one)
- [x] Proven on Titan Time Development: a constant changed and put back, stop, start and restart; the rest is SPB-287
- [x] Ships as a plugin release with tests against a local stand-in, a changelog entry and updated docs

## Notes

- Unknown: whether Mendix accepts only the changed settings or needs the whole set. Test it first.
- Environment variables can't be set by token.
- From SPB-265: a plan is kept on disk and its text is shown, so a secret value must be given by file, shown as hidden and compared by fingerprint, never stored in the plan.

**Evidence (2026-12-23)**
- Real, on Titan Time Development: `planning/reviews/spb-268-evidence/titan-time-development.txt`. One constant 10 to 11 and back, every other setting unchanged both times, stop 13 s, start 1 min 48 s, restart 1 min 46 s, site 200.
- Pretend Mendix: `portal-environment.test.mjs`, 41 tests. Scaling, tags, webhooks, scheduled events and custom settings are only tried there, as agreed: SPB-287. Josh approved this on 2026-12-23 (autonomous plan page, all recommended answers).
- Four reviews with no context, then the combined review of the release.

**Released** in mendix-agentic 3.4.0 (21f5d5dd, 2026-12-23). Whole suite run before it: 1,621 tests, 1,613 passed, 7 skipped, 1 failed and was fixed; what changed after it was run again and passed.
