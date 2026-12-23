---
id: SPB-276
title: A temporary QA check goes on its own page, not an existing one
type: task
status: in-progress
priority: P3
epic: 
estimate: S
assignee: josh
labels: [workflow]
depends_on: []
requested_by: 
---

# SPB-276 — A temporary QA check goes on its own page, not an existing one

## Context

Found by the ROLE-2 test ticket (SPB-251, 2026-12-22). QA put a temporary button on the home page to run a check, then removed it. The page came back
the same, but its internal ids had all changed, so it showed as changed in the commit and Josh had to be asked about it.

## Acceptance criteria

- [ ] The Solution Architect and QA texts say a temporary check goes on its own throwaway page, deleted afterwards.
- [ ] On the throwaway, a check done that way leaves no existing page in the change list.

## Notes

- How such a page is opened without touching navigation (a page URL, for one) has to be settled first.
- **How it is opened (settled 2026-12-22, throwaway, 11.12.6): not by its own address.** A page made over the connection with its `url` set
  was built into the app with the right roles, but `/p/<url>` answered "The page you requested was not found", with sign-in off and,
  signed in as the demo user, with it on. Why wasn't found out. What works: a temporary flow, run from the signed-in browser with
  `mx.data.action`. It needs no page; when the check needs a screen, a second temporary flow opens the temporary page.
- **Evidence, sign-in on, as the demo user:** the flow alone ran and "Check result: 2" was on screen; a flow without the user's role was refused
  ("failed for security reasons"); the opening flow showed the temporary page and its button gave the same message
  (`planning/reviews/spb-276-evidence/temporary-page.png`).
- **Afterwards:** the temporary documents were deleted; `git status` listed only `SPB Throwaway.mpr`, the index Studio Pro writes on every
  save: no page, flow or menu. They were deleted through the model service from a proof script, not with `restructure.mjs`,
  which needs an approved build; ROLE-2 used that one for its flow.
