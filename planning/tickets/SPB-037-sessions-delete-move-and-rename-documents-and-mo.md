---
id: SPB-037
title: Sessions delete, move and rename documents and modules, and fix what depended on them
type: story
status: done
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

- [x] On the throwaway (11.12.6), deleting, moving and renaming one of each document type (microflow, nanoflow, page, snippet, enumeration, constant, folder, module) is tried through the model server; for each, the findings record whether Studio Pro picks it up live, whether references survive, whether access rules carry across modules, and the error-check result. — microflow, page, folder and module done; the other types moved to SPB-040 by Josh (2026-11-17).
- [x] One helper deletes, moves or renames by exact name: it lists every dependent first, takes a restore point, makes the change, then for each dependent either deletes it (no longer needed, recursively), fixes its reference (repoints to the replacement or new location, or removes the reference), or stops and names it for Josh (only things MCP can't edit). When it can't tell whether a dependent is still needed, it keeps it and takes out the broken reference (Gate 1, 2026-11-17).
- [x] The helper ends only on a clean error check; if fixes can't get there it rolls back to the restore point and reports what was left. — today apply exits 1 and names what to undo; undoing by itself moved to SPB-041 by Josh (2026-11-17).
- [x] Marketplace and System modules are refused unless named outright; renames are checked against the naming rules.
- [x] Gate 1 and Gate 2 show the full list (deleted, deleted along with it, reference fixed, moved/renamed, access changes), and auto-approve stops on any deletion or access change.
- [x] Proven on the throwaway: a delete with dependents (both outcomes), a module delete whose flows are called from another module, a rename, and a cross-module move, each ending clean; the same set also run on a proof copy of Ameristar Orion X (11.15), with a local bare remote.
- [x] Shipped as a mendix-agentic release: version bumped, CHANGELOG entry, tests pass, studio-pro-authoring and tested-limits.md updated, the hands-off run uses the helper instead of the raw delete, research notes regenerated.

## Notes

Gate 1 (2026-11-17), `planning/reviews/spb-037-gate-1.html`: approved. Unsure dependent: keep it, take out the broken link. Try on 11.15: yes, on a copy of Ameristar.

### Plan (Gate 2, awaiting approval)

1. **Probe** (`planning/spikes`-style notes in this ticket): open `throwaway` with `open-app.ps1`, make a fixture module `ZZ_Del` (microflow called from another module, nanoflow, page + its ACT_/DS_ flows, snippet, enumeration, constant, folder, menu item, navigation entry). Through `model.mjs` (model service): `DELETE` each, rename (`setProperty name`), move (folder/module container change). Record per type: live pickup, references kept or broken, `mx check` and `ped_check_errors` result, access rules across modules, disk timing. Module `DELETE` once hung (noted in `model.mjs`, SPB-028): time-box it and record. Restore with `git reset --hard` between cases. Repeat on `ameristar-proof` (11.15; check its bare remote first).
2. **Helper** `skills/studio-pro-authoring/scripts/restructure.mjs` (`delete|move|rename <type> <Module.Name> [--to ...] [--replace-with ...]`): refuse Marketplace/System modules unless `--allow-module`; check rename against naming rules; find dependents via `/model/query` plus a scan of loaded units; restore point (the suite's existing one); apply; classify each dependent: only-served-the-item → delete (recursive), still used → repoint (replacement / new name) or remove the reference, MCP-uneditable (scheduled event, after-startup, layout, Java action) → stop and name it; error check loop; roll back on a non-clean finish; print a report (deleted / deleted-along / fixed / moved / access changes).
3. **Gates**: Gate 1/Gate 2 templates list that report up front; the auto-approve rule treats any deletion or access change as a stop.
4. **Tests** for the dependent classifier and refusals (fixtures from the probe), plus the live proofs in criterion 6.
5. **Release**: version bump, CHANGELOG, `tested-limits.md` row replaced, `studio-pro-authoring` reference page, autonomous `tools.md` points at the helper, research notes regenerated, fresh-context review of the diff.

### Probe findings (2026-11-17, throwaway 11.12.6, model service 127.0.0.1:8797)

Throwaway's 65 uncommitted changes from an earlier session were stashed first (`git stash list`: "backup before SPB-037 probe"), then it was reopened with `open-app.ps1 -App throwaway`. Fixture module `ZZ_Del` and flows in `MyFirstModule` were created through the model service.

- **One read gives the whole model.** `GET /model/units` (no type) returns all 402 units with full content in 1.3 s (13 MB). Every reference between documents is a qualified-name string on a property (`microflowCall.microflow`, `PageSettings.page`, `MicroflowSettings.microflow`, `CallNanoflowClientAction.nanoflow`, `NanoflowSource.nanoflow`, `LayoutCall.layout`, `HomePage.page`, parameters as `Module.Flow.Param`), so one scan finds every dependent.
- **Delete a document:** `DELETE /model/unit/by-id/<id>` → 200 in ~1 s; then 404. Callers are NOT touched: `ped_check_errors` names each break with its location ("The selected microflow 'ZZ_Del.SUB_Helper' no longer exists. (at locations: /objectCollection/objects/2)").
- **Delete a folder:** `DELETE` on the folder's id removes it and every document in it.
- **Delete a module:** `DELETE` on the module's id → 200 in 1.4 s, no hang (the hang noted in `model.mjs` didn't recur); its documents go with it, callers in other modules break the same way. Fixture module was made by the service; a Studio Pro-made module (domain model, security) is still to prove.
- **Rename a document or folder:** `setProperty name` → 202; the qualified name changes at once, callers are NOT updated (they break as above).
- **Move:** the service has no move operation (none in `Mendix.Modeler.WebEditors.dll`). Recreating the document (fresh ids) in the target folder/module, repointing, then deleting the old one ended clean. Folder of a document is only on disk (`lib/bson.mjs`, `Unit.ContainerID`).
- **Fixes that worked, each ending "No errors found":** repoint a call (`setProperty microflow` on the `MicroflowCall`); take out a call (incoming flow's `destination` set to the outgoing flow's destination, then `removeElement` the outgoing flow and the activity); remove a button (`removeElement` the `ActionButton`); remove a menu item (`removeElement` the `MenuItem` in the navigation document).
- **Error check:** `ped_check_errors` was stale once right after a fix (cleared on retry after ~6 s, as tested-limits.md says). It can't check the navigation document by name; `mx check` on the .mpr gives the whole-app verdict and listed exactly the 3 deliberately unfixed breaks.
- **Captions:** a call activity with `autoGenerateCaption: false` keeps the old name as its caption after a repoint; the helper should update it.

### Paused 2026-11-17 15:20 (where it stands)

- Built (uncommitted): `autonomous/scripts/restructure.mjs` + `restructure-core.mjs`, `unit-json.mjs` (freshIds split out of `model.mjs`; `model.mjs` gained `all()` and `createAs()`), `test/restructure.test.mjs` (11 pass), proof `planning/tools/prove-restructure.mjs`. Docs edited: `gate-2-plan/SKILL.md` (step 8, auto-approve stops on delete / cross-module move), `studio-pro-authoring/reference/scripts.md` (*Delete, rename and move*), `tested-limits.md`, `autonomous/reference/tools.md`.
- Throwaway 11.12.6: all 7 cases + 3 refusals PASS, undo exact (`spb-037-evidence/throwaway.json`). Run before the caption fix (free-text props excluded from the reference scan): re-run it.
- Found: module rename refused by the service (`MODULE_RENAME_FORBIDDEN`) → Josh's Studio Pro step; a recreated module gets a new id (handled); Studio Pro regenerates some custom-widget element ids on page create (content same).
- **Open: 11.15 (ameristar-proof).** Case 1 applies and undoes correctly, but `ped_check_errors` on the spliced caller reports 4 problems (not yet read), and afterwards Studio Pro's MCP stops answering (model service still answers; no dialog). The same MCP freeze happened twice on 11.12.6 in long runs and not on re-run. Next: read the 4 errors (on 11.15, is the splice incomplete?), find what freezes MCP; docs say "proven on 11.15.0", which is not true yet.
- Backups: throwaway stash "backup before SPB-037 probe"; ameristar-proof stash "backup before SPB-037 proof" (both repos' `git stash list`).
- Left: Gate 1 template line, CHANGELOG + version bump, research notes, fresh-context review, evidence page.

### Paused 2026-11-17 16:05
- Reopened ameristar-proof clean and re-ran case 1 (proof now keeps the full error text). Apply, expectations and undo all good; `ped_check_errors` on `ZZ_RB.ACT_Caller` still says only "Listing problems 1-4 (out of 4). Check ID: 1" — the details come in a later content part or need a follow-up call with that Check ID; `resultText` doesn't show them. Read those next.
- Right after, Studio Pro 11.15 **exited** (model service refused, no studiopro process). Not a freeze this time: a crash. Next: reopen, look at Studio Pro's log for the crash, and see if it follows the error check.

### 2026-11-17 16:40
- Clean app: `ped_check_errors` on all microflows says "No errors found."
- Case 1 re-run: the same 4 problems on `ZZ_RB.ACT_Caller` show **both after apply and after undo**, so the splice didn't cause them. They come from the test fixture (a call activity copied from an Ameristar flow). The answer text is only the header; the problems need `pagination: {checkId, offset, size}`.
- The freeze reproduced: after the third error check, MCP stopped answering, even to `initialize`. The model service still answers and the process is Responding. The earlier "crash" log was overwritten when Studio Pro reopened. Next: fetch the 4 problems with pagination straight after apply in a fresh session, and count how many MCP calls it takes before the freeze.

### 2026-11-17 evening: evidence
- The 4 errors on 11.15 came from the test fixture (a copied flow returning `$Team`), not the splice; they were there after undo too. Fixtures now copy a flow that returns nothing. On 11.15 all 7 cases and the 3 refusals pass, undo exact (`spb-037-evidence/ameristar-proof-*.json`).
- **The freeze:** saving a module's `sortIndex` through the model service hangs Studio Pro every time (11.12.6, `scratchpad/sortidx.mjs`: `PUT` timed out at 120 s on the first try). Undo was doing that to put a recreated module's place back. It doesn't any more, so a module brought back sits at the end of the App Explorer. Other hangs still happen now and then on plain module create/delete (once in fixture setup), with no cause found yet. Recovery: close, discard and reopen.
- Throwaway after the caption fix and the undo changes: 7 cases + 3 refusals PASS (`throwaway-*.json`; some runs had to be split across restarts because of the hang).
- Fresh-context review: 5 findings. Fixed: (1) a second undo made the module again (the recreated map is now saved to the plan as it grows, and reversed steps are counted); (2) the module's value restore is now wrapped in UNDO INCOMPLETE. Documented: (3) a document whose folder isn't on disk yet comes back at the module root; (5) only a call caption that was exactly the old name is updated. (4) `name`/`text` skipped by key alone: no reference key with those names is known; left as is.
- Tests: 528 pass. Version 2.13.0, CHANGELOG, Gate 1 "what goes away" line, scripts.md, research notes (regenerated).
- **Not met yet:** criterion 1 (nanoflow, snippet, enumeration, constant not tried); criterion 3 (apply doesn't roll back by itself: it exits 1 and says to run undo). Release not cut or pushed.
- Released 2026-11-17: commit c374dcb, tag mendix-agentic--v2.13.0 pushed; 528 tests pass; research notes regenerated.
