---
id: SPB-037
title: Sessions delete, move and rename documents and modules, and fix what depended on them
type: story
status: in-progress
priority: P1
epic: 
estimate: L
assignee: josh
labels: [authoring, suite]
depends_on: []
requested_by: 
---

# SPB-037 — Sessions delete, move and rename documents and modules, and fix what depended on them

## Context

Josh asked (2026-11-16) for sessions to delete flows, pages, modules and other documents, and (2026-11-17) to move and rename them too. Today tested-limits.md says 'Move or delete a document: no tool, Josh's Studio Pro step'; only the hands-off run's raw model.mjs delete exists, with no safety. Josh's decisions: whole modules are deletable; a delete goes ahead even with dependents, and afterwards each dependent is either deleted too (no longer needed) or kept with its reference fixed (still used); moving and renaming are part of this ticket.

## Acceptance criteria

- [ ] On the throwaway (11.12.6), deleting, moving and renaming one of each document type (microflow, nanoflow, page, snippet, enumeration, constant, folder, module) is tried through the model server; for each, the findings record whether Studio Pro picks it up live, whether references survive, whether access rules carry across modules, and the error-check result.
- [ ] One helper deletes, moves or renames by exact name: it lists every dependent first, takes a restore point, makes the change, then for each dependent either deletes it (no longer needed, recursively), fixes its reference (repoints to the replacement or new location, or removes the reference), or stops and names it for Josh (things MCP can't edit, or a genuine toss-up).
- [ ] The helper ends only on a clean error check; if fixes can't get there it rolls back to the restore point and reports what was left.
- [ ] Marketplace and System modules are refused unless named outright; renames are checked against the naming rules.
- [ ] Gate 1 and Gate 2 show the full list (deleted, deleted along with it, reference fixed, moved/renamed, access changes), and auto-approve stops on any deletion or access change.
- [ ] Proven on the throwaway: a delete with dependents (both outcomes), a module delete whose flows are called from another module, a rename, and a cross-module move, each ending clean.
- [ ] Shipped as a mendix-agentic release: version bumped, CHANGELOG entry, tests pass, studio-pro-authoring and tested-limits.md updated, the hands-off run uses the helper instead of the raw delete, research notes regenerated.

## Notes
