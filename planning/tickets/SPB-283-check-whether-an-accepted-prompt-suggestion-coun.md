---
id: SPB-283
title: Check whether an accepted prompt suggestion counts as a typed Portal yes
type: bug
status: in-progress
priority: P2
epic: 
estimate: 
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-283 — Check whether an accepted prompt suggestion counts as a typed Portal yes

## Context

Found by SPB-280 (2026-12-23). Claude Code can suggest Josh's next message, and Tab then Enter sends it (marked suggestion_accepted in the transcript). A suggested yes with the code may count as typed in hooks/portal-yes.mjs. Not tested.

## Acceptance criteria

- [x] It is known whether an accepted suggestion counted as typed
- [x] Only a message recorded as typed counts as a yes, for every kind of yes

## Notes

- Finding: very probably it counted, since the hook gets no sign of a suggestion. The session's own record does (`promptSource`), and a throwaway session showed that the hook's `prompt_id` equals the record's `promptId` and that the entry is there when a command starts.
- Evidence: `lib/typed-message.mjs`, `test/typed-message.test.mjs`.
- Reviewed by fresh reviewers in three rounds (nothing high; everyday misses and false alarms fixed, rarer ones documented in the README).
- The desktop app records Josh's own messages as `sdk`, so no typed yes counts there; the message says to use a terminal.
- Limit: what another program types into the terminal looks typed. An accepted suggestion hasn't been tried live: SPB-295.
- Released in 3.5.0 (starter 3.1.1).
