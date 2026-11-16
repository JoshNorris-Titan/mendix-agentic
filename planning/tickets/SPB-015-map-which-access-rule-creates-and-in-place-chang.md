---
id: SPB-015
title: Map which access rule creates and in-place changes each Studio Pro version accepts
type: spike
status: in-progress
priority: P1
epic: 
estimate: M
assignee: josh
labels: [studio-pro, security]
depends_on: []
requested_by: 
---

# SPB-015 — Map which access rule creates and in-place changes each Studio Pro version accepts

## Context

The suite can add and remove whole access rules on 11.12.6 and 11.15, but removing did not take effect on 11.12.2, and changing an existing rule in place (XPath, create/delete, roles, default rights, one member's rights) has never been tried. 11.12.2 is the version for Titan Time, WebCoQuote, DataConnect and Purchasing. Without this, sessions hand Josh Studio Pro steps for every rule change. Prep from SPB-294 (removed 2026-11-16, recoverable with git show 80f636f) covers the read shapes, the Main.Assignment example and the matching problem.

## Acceptance criteria

- [ ] A probe script (`probe-access-rules.mjs`, modelled on `probe-writes.mjs`) runs on the throwaway (11.12.6), a Titan Time proof copy (11.12.2) and an 11.15 app, in a `ZZ_AccessRules` test module. It tries: add a rule, remove a rule, and in-place `set` of `xPathConstraint`, `allowCreate`, `allowDelete`, `moduleRoles`, `defaultMemberAccessRights` and one member's `accessRights`.
- [ ] Each attempt records: the call, whether it was accepted, the read-back, the error check, and whether every other rule and member on the entity stayed the same. Raw output is saved under `planning/reviews/spb-015-evidence/`.
- [ ] `tested-limits.md` has a row per operation per version (works / refused / accepted but did not take effect), and names the Studio Pro steps to hand Josh where it fails.
- [ ] Any version that can't be reached (no 11.15 proof copy, Titan Time open) is recorded with the reason instead of guessed.

## Notes
