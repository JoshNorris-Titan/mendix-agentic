---
id: SPB-066
title: Studio Pro 11.17 support — the suite works on 11.17, through the connection wherever it can
type: epic
status: backlog
priority: P1
epic: 
estimate: 
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-066 — Studio Pro 11.17 support — the suite works on 11.17, through the connection wherever it can

## Context

Josh asked (2026-12-09) for the suite to work on Studio Pro 11.17, and for anything the connection can do to go through it instead of a PowerShell script. Probed on an 11.17 copy of the throwaway: the connection replaced every ped_* tool with one script tool (lisp_run_script) and reaches far more of the model.

## Acceptance criteria

- [ ] SPB-067 to SPB-072 are done or cancelled with a reason.
- [ ] A ticket on an 11.17 proof copy runs from plan to a pushed ticket branch with the suite's checks on.
- [ ] Every PowerShell script the suite still has on 11.17 is one the connection has no route for (listed below).

## Notes

### Probe, 2026-12-09 (11.17 copy of the throwaway)

Setup: `C:UsersJoshMendixspb-throwaway-1117` (clone of the throwaway, `mx convert --in-place` to 11.17.0,
own bare remote `spb-throwaway-1117-remote.git`), `planning/tools/apps.json` key `throwaway-1117`, MCP 7800,
model service 8801 (8800 is held by an ssh tunnel to merger-box). A clone must also bring
`refs/notes/mx_metadata` from the old remote, or Studio Pro's fetch fails and vc_commit times out.

**Tools (10):** compile_java, execute_handler, glob, lisp_run_script, list_modules, pg_patch_page, pg_read_page,
query_handlers, read_file, write_file. Every ped_* tool is gone. A resource `mendix://studio-pro/system-prompt`
documents the script language (find-document, list-folder, read, describe, create, update, delete-document,
create-module, check-errors).

**Handlers (28):** translation (5), install_marketplace_module, marketplace search, mendix_app (run/stop/status;
run refuses with model errors; timeoutSeconds max 120), playwright_status plus 17 browser_* handlers,
search_mendix_knowledge_base, vc_commit, vc_push.

**Document types the script reaches:** domain model, view entities, pages, layouts, building blocks, page
templates, snippets, microflows, workflows, enumerations, Java actions, JavaScript actions, database
connections, constants, queues, menus, regular expressions, navigation, project security, module security,
data transformers, JSON structures, XML schemas, project settings, module settings, CDC services, Excel
importer templates, import and export mappings, consumed OData; read-only: document templates, icons, images.
**Not reached:** nanoflows (`'Microflows$Nanoflow' is not a document type`), scheduled events.

| Probe | Result |
|---|---|
| create a constant (script) | `Created`; .mpr time moved, unit files on disk: saves itself |
| update it | `success`; the unit file on disk holds the new value: saves itself |
| check-errors, document and whole app | `No problems found` |
| /version-control/changes.json | lists the added folder and constant |
| vc_commit | 9.9 s, `Committed successfully.`, no window; commit has Studio Pro's mx_metadata note |
| vc_push | 2.0 s, `Push succeeded.`; the remote has the commit and the note |

### What can leave PowerShell for the connection

| Script | 11.17 connection route | Ticket |
|---|---|---|
| save-app.ps1 | none needed: writes save themselves | SPB-068 |
| sp-commit.ps1; sp-merge commit, commit -Local, push | vc_commit, vc_push (also on 11.15) | SPB-069 |
| run-app.ps1 | mendix_app (already used on 11.15; the script stays for 11.12) | SPB-067 |
| open-app, open-studio-pro, launch-core, kickoff | none: the connection exists only once Studio Pro is open | stays |
| close-app.ps1 | none | stays |
| sp-merge pull, merge, abort, conclude, revert | none | stays |
| convert-ui.ps1 | none (no nanoflows, no convert) | stays |
| private-value.ps1 | none | stays |
