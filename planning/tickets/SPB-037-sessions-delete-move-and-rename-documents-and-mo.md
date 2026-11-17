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
- [ ] One helper deletes, moves or renames by exact name: it lists every dependent first, takes a restore point, makes the change, then for each dependent either deletes it (no longer needed, recursively), fixes its reference (repoints to the replacement or new location, or removes the reference), or stops and names it for Josh (only things MCP can't edit). When it can't tell whether a dependent is still needed, it keeps it and takes out the broken reference (Gate 1, 2026-11-17).
- [ ] The helper ends only on a clean error check; if fixes can't get there it rolls back to the restore point and reports what was left.
- [ ] Marketplace and System modules are refused unless named outright; renames are checked against the naming rules.
- [ ] Gate 1 and Gate 2 show the full list (deleted, deleted along with it, reference fixed, moved/renamed, access changes), and auto-approve stops on any deletion or access change.
- [ ] Proven on the throwaway: a delete with dependents (both outcomes), a module delete whose flows are called from another module, a rename, and a cross-module move, each ending clean; the same set also run on a proof copy of Ameristar Orion X (11.15), with a local bare remote.
- [ ] Shipped as a mendix-agentic release: version bumped, CHANGELOG entry, tests pass, studio-pro-authoring and tested-limits.md updated, the hands-off run uses the helper instead of the raw delete, research notes regenerated.

## Notes

Gate 1 (2026-11-17), `planning/reviews/spb-037-gate-1.html`: approved. Unsure dependent: keep it, take out the broken link. Try on 11.15: yes, on a copy of Ameristar.

### Plan (Gate 2, awaiting approval)

1. **Probe** (`planning/spikes`-style notes in this ticket): open `throwaway` with `open-app.ps1`, make a fixture module `ZZ_Del` (microflow called from another module, nanoflow, page + its ACT_/DS_ flows, snippet, enumeration, constant, folder, menu item, navigation entry). Through `model.mjs` (model service): `DELETE` each, rename (`setProperty name`), move (folder/module container change). Record per type: live pickup, references kept or broken, `mx check` and `ped_check_errors` result, access rules across modules, disk timing. Module `DELETE` once hung (noted in `model.mjs`, SPB-028): time-box it and record. Restore with `git reset --hard` between cases. Repeat on `ameristar-proof` (11.15; check its bare remote first).
2. **Helper** `skills/studio-pro-authoring/scripts/restructure.mjs` (`delete|move|rename <type> <Module.Name> [--to ...] [--replace-with ...]`): refuse Marketplace/System modules unless `--allow-module`; check rename against naming rules; find dependents via `/model/query` plus a scan of loaded units; restore point (the suite's existing one); apply; classify each dependent: only-served-the-item → delete (recursive), still used → repoint (replacement / new name) or remove the reference, MCP-uneditable (scheduled event, after-startup, layout, Java action) → stop and name it; error check loop; roll back on a non-clean finish; print a report (deleted / deleted-along / fixed / moved / access changes).
3. **Gates**: Gate 1/Gate 2 templates list that report up front; the auto-approve rule treats any deletion or access change as a stop.
4. **Tests** for the dependent classifier and refusals (fixtures from the probe), plus the live proofs in criterion 6.
5. **Release**: version bump, CHANGELOG, `tested-limits.md` row replaced, `studio-pro-authoring` reference page, autonomous `tools.md` points at the helper, research notes regenerated, fresh-context review of the diff.
