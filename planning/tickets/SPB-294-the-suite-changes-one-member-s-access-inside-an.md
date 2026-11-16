---
id: SPB-294
title: "The suite changes one member's access inside an existing entity access rule on its own"
type: story
status: in-progress
priority: P1
epic: SPB-097
estimate: M
assignee: josh
labels: [studio-pro, security]
depends_on: []
requested_by: 
---

# SPB-294 — The suite changes one member's access inside an existing entity access rule on its own

## Context

Josh was handed manual Studio Pro steps for a Titan Time change - open Main domain model, Assignment, Access rules; in the Main.Consultant rule (own assignments) and the Main.Anonymous rule (approval link) set PreApprovedHoursPM and PreApprovedHoursCustomer to None. The suite already adds and removes whole rules over MCP (security.md, tested-limits.md) but has never tested changing one member's accessRights inside an existing rule, so sessions fall back to handing Josh steps. Untested means a session might also guess a path and silently change the wrong rule (rules combine with OR) or the wrong member.

## Acceptance criteria

- [ ] On the throwaway app (11.12.6) and a Titan Time proof copy (11.15), a test changes one member's `accessRights` inside an existing rule over MCP. The change reads back, every other member and rule on the entity is unchanged, and Studio Pro shows no "Entity access is out of date" error. The before and after reads are saved as evidence.
- [ ] The rule to change is found by its module roles, never by position. The member is found by its qualified attribute or association name. When the role or member matches nothing, or matches more than one thing, the session stops and asks Josh rather than guessing.
- [ ] `security.md` gets a "Changing one member's access" section with the call shape, the read-back check and the rule-finding rule. `tested-limits.md` records the result on both versions. If a version refuses the change, it says so and names the Studio Pro steps to hand Josh in its place.
- [ ] Gate 2 plans list a change to member access as an MCP step, not a step for Josh to do by hand, on the versions where the test passed.
- [ ] Released as a suite version with a CHANGELOG entry, and the plugin tests pass.

## Notes

- Example request (2026-11-16): on `Main.Assignment`, set `PreApprovedHoursPM` and `PreApprovedHoursCustomer` to None in the `Main.Consultant` rule and the `Main.Anonymous` rule.
- Already known: adding and removing whole rules works on 11.12.6 and 11.15 (`tested-limits.md`). Changing a member inside a rule has never been tried.
