---
id: SPB-019
title: The suite adds and removes module roles on a user role
type: story
status: in-progress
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

- [ ] Reachability recorded in `tested-limits.md` for 11.12.2, 11.12.6 and 11.15, with evidence.
- [ ] Where reachable: add and remove proved on a test role, before/after reads saved, nothing else changed.
- [ ] Where reachable: the script and its tests exist and refuse no-match, duplicate and last-System-role cases.
- [ ] `security.md` and the Gate 2 skill state who does the step on each version, and the hand-off steps for versions that refuse.
- [ ] Released as a suite version with a CHANGELOG entry; plugin tests pass.

## Notes

- Planned 2026-11-16, not started. Josh will say when to execute.
- Tests need a test user role and module roles on the throwaway; module roles may themselves need creating by hand if module security is still unreachable.
