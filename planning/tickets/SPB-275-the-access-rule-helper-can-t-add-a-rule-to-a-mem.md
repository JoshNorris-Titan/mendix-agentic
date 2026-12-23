---
id: SPB-275
title: "The access-rule helper can't add a rule to a memory-only entity"
type: bug
status: done
priority: P3
epic: 
estimate: S
assignee: josh
labels: [security]
depends_on: []
requested_by: 
---

# SPB-275 — The access-rule helper can't add a rule to a memory-only entity

## Context

Found on 2026-12-22 by the ROLE-1 test ticket on the throwaway (SPB-251). `access-rules.mjs --new-rule` always asks for `--xpath`
(`lib/access-rules-core.mjs:236`), but Mendix takes no row constraint on a non-persistable entity. The session had to write the rule
directly and read it back by hand, so the helper's own checks were skipped.

## Acceptance criteria

- [x] `--new-rule` on a non-persistable entity works without `--xpath`, and refuses one if given (tested).
- [x] A persistable entity, or one that can't be told, still needs `--xpath` (tested).
- [x] The security chapter says so.

## Notes

- `persistableOf` in the same file already tells the two apart.
- **Correction (2026-12-22): it did not tell them apart.** On 11.12.6 the entity list the helper read gives only the generalization's
  type, for stored and never-stored entities alike, so every entity counted as stored. The helper now reads
  `/entities/N/generalization`, which has `persistable`; a read without it counts as "can't tell".
- **What Mendix takes on such an entity** (throwaway, 11.12.6, project security on): a row constraint is refused (CE0006), a member with
  `None` is refused (CE0073), a rule naming every member with ReadOnly or ReadWrite is clean. With project security off, neither
  the connection's error check nor `mx check` reports either one, so the helper refuses both itself.
- **Evidence, on the throwaway with security on:** a temporary never-stored entity `ZZ_Npe`: `--xpath` given: refused (CE0006 named);
  one member left out: refused (CE0073 named); both members named: the printed call was made and `check` said
  "OK: every intended change landed, nothing else moved, and the error check is clean", exit 0; then one member widened to ReadWrite,
  same OK. The stored `ZZ_FirstRule` without `--xpath`: "--new-rule needs --xpath". Entity deleted again, checkout clean.
- **Tests:** those in `access-rules.test.mjs` named SPB-275, one through a stand-in Studio Pro; that one fails when the reading fix is taken out.
- **Other versions, on blank apps (2026-12-22):** 11.12.2 and 11.17.0 also tell the two apart; the helper planned the rule, its call landed and
  `check` was clean on both.
- **Security chapter:** `reference/security.md`, *New rule on an entity that is never stored*.
- **Review:** four fresh reviews; the last found nothing important or minor. A specialization still counts as "can't tell", and the helper says to check
  the parent. **Tests at 1d62988d:** suite 1265 pass, 0 fail, 7 skipped (browser, passed apart: 30); live 27; starter and tools 85. Released in 3.0.1.
