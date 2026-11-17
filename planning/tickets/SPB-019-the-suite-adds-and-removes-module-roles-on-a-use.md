---
id: SPB-019
title: The suite adds and removes module roles on a user role
type: story
status: in-review
priority: P2
epic: 
estimate: M
assignee: josh
labels: [studio-pro, security]
depends_on: []
requested_by: 
---

# SPB-019 — The suite adds and removes module roles on a user role

## Context

Tickets often need a user role to gain or lose a module role (e.g. give `Manager` the new `Reports.Viewer`). Today `tested-limits.md` says project security (`Security$ProjectSecurity`, where `/userRoles/N/moduleRoles` lives) is **not reachable** over MCP on 11.12.6 (`Unknown document type`), so every such change is handed to Josh as Studio Pro steps. This plan finds out whether that is still true per version and, where it isn't, gives the suite a safe, checked way to do it.

## Plan

1. **Spike: can it be reached at all?** On the throwaway (11.12.6), `tt-proof` (11.12.2) and an 11.15 copy, try `ped_read_document` on `Security$ProjectSecurity` (no `documentName`), with `paths: ["/userRoles"]` as well as a bare read. Also try other routes: the no-person Studio Pro tools, and any newer MCP security tools. Record each result in `tested-limits.md`. **If nothing can read or write it on any version, stop here:** the deliverable becomes step 6 only (better hand-off steps), and the ticket is closed with that finding.
2. **Prove the write** where reading works: on a test user role, `add` one qualified module role to `/userRoles/N/moduleRoles`, read back, then `remove` it, read back. Check order, duplicates, that other roles are untouched, and that Studio Pro shows no security errors.
3. **Script `user-role-modules.mjs`** (read-only, like the others; the write goes through the session's MCP tool and its hooks): `plan --user-role Manager --add Reports.Viewer --remove Old.Role` resolves the role by name (never index), checks each module role exists, refuses a duplicate add, a missing remove, or removing the role's last `System.*` role, saves a before snapshot and prints the exact calls. `check --snapshot` confirms only the intended changes landed. Unit tests on fixtures from the spike.
4. **Safety rules in `security.md`:** a new "Module roles on a user role" section. Adding access is always listed in the Gate 2 plan as a security change Josh approves; never touch the Administrator/anonymous roles without naming it; every user role keeps one System role.
5. **Gate 2:** list this as Claude's MCP step on versions where it passed, Josh's step elsewhere.
6. **Fallback hand-off text** for refused versions: exact Studio Pro clicks (App Security → User roles → Edit → tick module role).
7. **Release** with CHANGELOG, version bump, tests; update `research-notes.md` and rebuild its HTML.

## Acceptance criteria

- [x] Reachability recorded in `tested-limits.md` for 11.12.2, 11.12.6 and 11.15, with evidence.
- [x] Where reachable: add and remove proved on a test role, before/after reads saved, nothing else changed.
- [x] Where reachable: the script and its tests exist and refuse no-match, duplicate and last-System-role cases.
- [x] `security.md` and the Gate 2 skill state who does the step on each version, and the hand-off steps for versions that refuse.
- [x] Released as a suite version with a CHANGELOG entry; plugin tests pass.

## Notes

- Planned 2026-11-16, not started. Josh will say when to execute.
- Tests need a test user role and module roles on the throwaway; module roles may themselves need creating by hand if module security is still unreachable.

### Gate 1 (2026-11-16): approved

Page: `planning/reviews/spb-019-gate-1.html`.
1. Test all three versions: 11.12.2 (`tt-proof`), 11.12.6 (throwaway), 11.15 (make an Ameristar proof copy).
2. Administrator and anonymous roles are not off limits; change them as needed like any other role (Josh's comment settles it, so no separate ticket).

### Work (2026-11-16)

**The spike was already answered.** The suite's `autonomous/scripts/security.mjs` already reached project security through Studio Pro's model service (`user-role` creates a user role). So no connection spike: the new command `security.mjs user-role-modules <UserRole> --add/--remove` sets the role's `moduleRoles` with one `setProperty`. Logic in `user-role-modules.mjs` (pure), unit tests `test/user-role-modules.test.mjs` (6 pass).

**Evidence per criterion.**
1. `node planning/tools/prove-user-role-modules.mjs <app>` on `throwaway` (11.12.6), `tt-proof` (11.12.2), `ameristar-proof` (11.15.0): all six steps `works`, `ALL CLEAN` on each. JSON in `planning/reviews/spb-019-evidence/<app>.json`. Recorded in `tested-limits.md`.
2. Same runs: add/remove on probe role `ZZ_RoleProbe` and on an existing role (Administrator; Administrator; ConfigurationAdmin), other roles unchanged, probe deleted, user roles equal to before. `mx check` (11.12.6) on a copy with an added role vs without: identical (`throwaway-mx-check-*.txt`; the 1081 errors are theme errors from copying without the theme folder, same in both).
3. Refusals covered by the unit tests: unknown role/module role, unqualified name, duplicate add, missing remove, add+remove same, no System role left.
4. `security.md` "Module roles on a user role", `gate-2-plan` step 7, `autonomous/reference/tools.md`.
5. Suite 2.8.0, CHANGELOG entry; full suite 517/517 pass. Fresh no-context review: no correctness bugs; its two minor points fixed (System-role check only blocks removing the last one; removes de-duplicated), 518/518 pass. Released: commit 4cf17ea, tag `mendix-agentic--v2.8.0`, `release` moved.

**Close-out (2026-11-16).** Discovered: an older `tested-limits.md` row still called user and module roles Josh-only steps; fixed in 2.8.1 (docs only). Nothing invalidated or deferred; no decision records exist.
