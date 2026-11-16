---
id: SPB-017
title: Sessions create and change access rules themselves and plans say so
type: story
status: done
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

- [x] `security.md` has a section on creating and changing access rules: the call shapes, how to find the rule, the per-version results from SPB-015, running `access-rules.mjs` before and after every rule write, and the Studio Pro steps to hand Josh where a version refuses.
- [x] `scripts.md` documents `access-rules.mjs`.
- [x] `gate-2-plan` lists access rule creates and changes as Claude's steps on the versions where they work. Any change that gives more access (new rule, wider XPath, more rights, create/delete, added role) is flagged as a security change for Josh's approval; reductions are listed plainly.
- [x] The house rules still hold for every rule written: row constraint, no create or delete, `defaultMemberAccessRights` None sent explicitly.

## Notes
### Evidence (2026-11-16)
- security.md "Creating and changing access rules": per-version table (Claude/Josh per change, marked; a drift test reads it), plan before / check (exit 0) after every write, rule found by roles + XPath, call shapes incl. FALLBACK, Studio Pro steps for 11.12.2 refusals and every untested version, known limits. studio-pro-authoring/SKILL.md points there. scripts.md documents access-rules.mjs incl. --remove-rule, --xpath-is, --exception.
- gate-2-plan step 6 + templates/plan.md "Security changes for Josh's approval": widening (incl. an XPath change not plainly narrower, and any role a shared rule also covers) stops for Josh even under auto-approve; reductions listed plainly. Tested in gate-2-plan.test.mjs.
- House rules enforced by the helper: --create true, --delete true, empty XPath and default rights above None refused without --exception.
- Helper grew --remove-rule and first-rule-from-entity; untested versions get Studio Pro steps for every change.
- Live on throwaway 11.12.6 (0c89861): first rule on MyFirstModule.ZZ_FirstRule (no rules) and its removal, both check exit 0, error check clean. Logs: planning/reviews/spb-017-evidence/.
- Two fresh no-context reviews: round 1 (d70860a) 2 high (no remove-rule; doc vs helper on untested versions) + 4 lower, fixed in 1eb866c; round 2 (1eb866c) 4 medium/low, fixed in ff4754c. Merged to main; full plugin suite 492/492.
- Known limits recorded: owner-Both child associations in another module not found for a first rule; a generalization value never yet seen live (helper refuses one it cannot read).
