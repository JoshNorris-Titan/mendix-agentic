---
id: SPB-017
title: Sessions create and change access rules themselves and plans say so
type: story
status: in-progress
priority: P1
epic: 
estimate: S
assignee: josh
labels: [studio-pro, security]
depends_on: [SPB-015, SPB-016]
requested_by: 
---

# SPB-017 — Sessions create and change access rules themselves and plans say so

## Context

Once the spike and helper exist, the authoring docs and the planning gate must use them, or sessions keep handing Josh Studio Pro steps for rule changes. Giving more access is a security change Josh approves; taking access away is just listed.

## Acceptance criteria

- [ ] `security.md` has a section on creating and changing access rules: the call shapes, how to find the rule, the per-version results from SPB-015, running `access-rules.mjs` before and after every rule write, and the Studio Pro steps to hand Josh where a version refuses.
- [ ] `scripts.md` documents `access-rules.mjs`.
- [ ] `gate-2-plan` lists access rule creates and changes as Claude's steps on the versions where they work. Any change that gives more access (new rule, wider XPath, more rights, create/delete, added role) is flagged as a security change for Josh's approval; reductions are listed plainly.
- [ ] The house rules still hold for every rule written: row constraint, no create or delete, `defaultMemberAccessRights` None sent explicitly.

## Notes
