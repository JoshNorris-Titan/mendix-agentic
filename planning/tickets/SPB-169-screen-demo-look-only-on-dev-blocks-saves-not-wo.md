---
id: SPB-169
title: screen-demo — look only on dev blocks saves, not words
type: bug
status: done
priority: P1
epic: SPB-167
estimate: M
assignee: josh
labels: [screen-demo]
depends_on: [SPB-176]
requested_by: 
---



# SPB-169 — screen-demo — look only on dev blocks saves, not words

## Context

Audit of 2026-12-15 by eight no-context agents after 2.33.0; findings page planning/reviews/screen-demo-audit-2.html. Josh 2026-12-15: name/personal-data checks run only on production (dev and test hold test data), and nothing may make a video longer. On deployed targets the look-only guard only checks click and ok labels against a word list: type, pick and radio are not checked (Mendix on-change actions can save), word forms like Approved or Paid pass, and harmless Close or Cancel are refused.

## Acceptance criteria

- [x] On a look-only run the client's save and delete requests to the app are refused at the network level and the run fails with LOOK-ONLY naming the action, shown by a fixture test
- [x] type, pick and radio on a look-only run go through the same guard, shown by a test where an on-change save is refused
- [x] Close and Cancel are allowed; Approved and Paid style word forms are caught, shown by a unit test of the word check
- [x] The skill and writing-a-demo.md describe the guard as it now works, with its full word list

## Notes

Evidence (2026-12-15, 57/57 twice):
- Look-only deployed runs (accounts not in changeAccounts, everyone on production) refuse client commits, deletes and change-named microflow calls in the browser before they leave; LOOK-ONLY names the request (e.g. commit Fixture.Week). Service workers blocked on deployed runs. Test "look only on a deployed environment..." covers click, type, pick and radio on-change saves; a change account still saves.
- Word list: Close/Cancel removed; -ed/-ing forms and irregulars (Paid, Sent, Approval) caught; commit, rename, set, void, finalize, transfer, refund added. Unit tests "the look-only word check..." and "the look-only network check...".
- SKILL.md "Look, don't change" and writing-a-demo.md rows describe it, with the full list.
- Gap filed: newer Mendix calls microflows by operation id, unreadable by name, so those pass the guard (new ticket).

Close-out (2026-12-16, approved by Josh on planning/reviews/spb-167-evidence.html; shipped in 2.34.0 and 2.34.1). Discovered: work found on the way is filed as SPB-186 (masked field saved with its mask), SPB-187 (spike: read which microflows save from the model) and SPB-188 (before-recording gate, measured time table). Invalidated: none; SPB-166 was already cancelled at Gate 1 and folded into SPB-171/174/175. Deferrable: the ready queue (SPB-111, SPB-143, SPB-154) is unrelated and stays. Assumptions: no decision records exist (planning/decisions/ is absent).
