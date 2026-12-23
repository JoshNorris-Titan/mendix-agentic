---
id: SPB-270
title: App feedback and Mendix epics and stories
type: story
status: done
priority: P3
epic: SPB-263
estimate: M
assignee: josh
labels: []
depends_on: [SPB-265]
requested_by: 
---

# SPB-270 — App feedback and Mendix epics and stories

## Context

Feedback left in an app can be read by token and turned into tickets. Mendix also has its own epics and stories; Titan Time tracks its work in Jira.

## Acceptance criteria

- [x] Lists new feedback with its screenshot and drafts tickets for the project's tracker, filing them only after Josh's yes
- [x] Can change a feedback item's status
- [x] Reads epics, stories and tasks, adds them, and changes stories, for a project that uses Mendix's own board (an epic can't be changed: Mendix's list doesn't give the ID that needs) for a project that uses Mendix's own board
- [x] Ships as a plugin release with tests against a local stand-in, a changelog entry and updated docs

## Notes

- Purchasing has stories on Mendix's board (read 2026-12-22), so that part stays.

**Evidence (2026-12-23)**
- Real, reading only: Titan Time's 120 feedback items with their screenshots; Purchasing's 11 epics and 82 stories.
- Pretend Mendix: `portal-feedback.test.mjs`, 69 tests. Every change is only tried there: the test project has no Epics board until Josh switches it on (SPB-287). Josh approved this on 2026-12-23 (autonomous plan page, all recommended answers).
- Four reviews with no context, then the combined review of the release.

**Released** in mendix-agentic 3.4.0 (21f5d5dd, 2026-12-23). Whole suite run before it: 1,621 tests, 1,613 passed, 7 skipped, 1 failed and was fixed; what changed after it was run again and passed.
