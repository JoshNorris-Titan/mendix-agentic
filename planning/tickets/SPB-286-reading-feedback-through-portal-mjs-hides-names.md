---
id: SPB-286
title: Reading feedback through portal.mjs hides names and e-mail addresses
type: bug
status: done
priority: P2
epic: SPB-263
estimate: 
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-286 — Reading feedback through portal.mjs hides names and e-mail addresses

## Context

Found while building SPB-270 (2026-12-23), not checked by the main session. The older portal.mjs read feedback prints senders' names and e-mail addresses; the new look.mjs hides them. Make the older read hide them too, or point it to look.mjs.

## Acceptance criteria

- [x] `portal.mjs read feedback` and `read feedback-list` leave out who sent it, and hide the sender's name and e-mail addresses in the text
- [x] Ships as a plugin release with a test and a changelog entry

## Notes

**Evidence (2026-12-23):** `feedbackShown` in `lib/portal-feedback.mjs`; test "the plain read of feedback leaves out who sent it".

**Released** in mendix-agentic 3.4.0 (21f5d5dd, 2026-12-23). Whole suite run before it: 1,621 tests, 1,613 passed, 7 skipped, 1 failed and was fixed; what changed after it was run again and passed.
