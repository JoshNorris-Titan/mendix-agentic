---
id: SPB-015
title: Map which access rule creates and in-place changes each Studio Pro version accepts
type: spike
status: done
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

- [x] A probe script (`probe-access-rules.mjs`, modelled on `probe-writes.mjs`) runs on the throwaway (11.12.6), a Titan Time proof copy (11.12.2) and an 11.15 app, in a `ZZ_AccessRules` test module. It tries: add a rule, remove a rule, and in-place `set` of `xPathConstraint`, `allowCreate`, `allowDelete`, `moduleRoles`, `defaultMemberAccessRights` and one member's `accessRights`.
- [x] Each attempt records: the call, whether it was accepted, the read-back, the error check, and whether every other rule and member on the entity stayed the same. Raw output is saved under `planning/reviews/spb-015-evidence/`.
- [x] `tested-limits.md` has a row per operation per version (works / refused / accepted but did not take effect), and names the Studio Pro steps to hand Josh where it fails.
- [x] Any version that can't be reached (no 11.15 proof copy, Titan Time open) is recorded with the reason instead of guessed.

## Notes

### Evidence (2026-11-16)
- Probe `probe-access-rules.mjs` ran on throwaway 11.12.6 (port 7796), tt-proof 11.12.2 (7782) and an Ameristar proof copy 11.15.0 (7790). Raw JSON/logs: `planning/reviews/spb-015-evidence/`; README there names the three authoritative main runs.
- Result: add rule, set xPathConstraint/allowCreate/allowDelete, and remove/add of one moduleRoles entry work everywhere; set moduleRoles is refused everywhere (array). Remove rule, set defaultMemberAccessRights and set one member accessRights work on 11.12.6 and 11.15 and are refused on 11.12.2. Member remove+add in one call is partial on 11.12.2 (duplicate member, "Entity access is out of date") — never use it there.
- `tested-limits.md` "Access rule writes on three versions (SPB-015)" has the table and the 11.12.2 Studio Pro steps; `security.md` updated.
- Deviation: on 11.12.x module security is unreachable, so the test entity went in a module with existing roles (MyFirstModule, Main), not ZZ_AccessRules. On 11.12.6 only one role existed, so two-role moduleRoles edits were not exercised there (caveat in tested-limits).
- No version unreachable.
- Fresh no-context review of 3b4d85d: 8 findings (outcome ignored the error check, a stale run2 evidence file, single-role caveat, member read error, wrong run cited, --roles docs, damaged-entity caveat, open-app usage). All fixed in 62bb3fb; merged to main; full plugin tests 464/464.
- Josh to delete afterwards: ZZ_ entities on throwaway and tt-proof, and C:UsersJoshMendixspb-015-proof.
