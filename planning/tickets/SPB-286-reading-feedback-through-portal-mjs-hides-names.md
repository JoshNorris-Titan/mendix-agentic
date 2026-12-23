---
id: SPB-286
title: Reading feedback through portal.mjs hides names and e-mail addresses
type: bug
status: in-review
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

- [ ] `portal.mjs read feedback` and `read feedback-list` leave out who sent it, and hide the sender's name and e-mail addresses in the text
- [ ] Ships as a plugin release with a test and a changelog entry

## Notes

**Evidence (2026-12-23):** `feedbackShown` in `lib/portal-feedback.mjs`; test "the plain read of feedback leaves out who sent it".
