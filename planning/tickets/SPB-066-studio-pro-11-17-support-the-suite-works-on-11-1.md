---
id: SPB-066
title: Studio Pro 11.17 support — the suite works on 11.17, through the connection wherever it can
type: epic
status: done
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

## Plan

Order: SPB-067 → SPB-068 and SPB-069 (side by side) → SPB-070 → SPB-071 → SPB-072. One release at the end (Gate 1).
Every step is proven on `throwaway-1117` before it counts; projects on 11.12 and 11.15 keep their routes unchanged.

1. **One switch for "which connection is this".** The suite decides from `studioProVersion`: 11.12/11.15 keep the
   document tools, 11.17 uses the script tool; 11.16 and unknown versions read the live tool list. 11.17 is added to the
   tested versions (writes save themselves; error check by script).
2. **A small script reader** (`lib/lisp.mjs`) that every hook and script shares: splits a script into its top-level
   commands, tells reads from writes, and names the documents each write touches (create, update, delete-document,
   create-module), with Studio Pro's own answer ("Created Module.Doc") as the source of truth after the call.
3. **Hooks** (SPB-068): restore point, ledger, builder scope, preflight, approval gate and error gate all see a
   script write as a write; a clean `check-errors` clears what it covered; a read-only script counts as a read; a
   `delete-document` is handled like every other delete today. No save note on 11.17.
4. **Scripts** (SPB-067): the read client, check-all, find-affected-tests, access-rules, ds-smoke and the probes get the
   11.17 route; app-run keeps `mendix_app` (11.17 caps a run's wait at 120 s, so it polls status).
5. **Commit and push** (SPB-069): commit.mjs (hands-off) and vc.mjs (version-control skill) commit with `vc_commit` and
   push with `vc_push` on 11.15 and 11.17, after the same checks as today, then confirm by git (remote matches, note
   present). Behind the remote, pull and combine stay in Studio Pro's window; 11.12 keeps sp-commit.ps1. Claude still
   can't call `vc_*` directly: only those two scripts do, so the approval rules don't move.
6. **Authoring** (SPB-070): mf-build emits the 11.17 form; the authoring chapters, model-builder, model-reviewer,
   microflow-format, nanoflows (its microflow leg) and lint/pre-commit references gain the 11.17 way, pointing at
   `describe` and Studio Pro's served skills for syntax and keeping the suite's own house rules.
7. **New reach** (SPB-071): layouts and snippets built by Claude (the paste route stays for older versions), Java action
   definitions plus `compile_java`, JSON structures and mappings, user-role and access-rule changes, deleting documents.
   Each one moves only once proven; one that doesn't hold keeps its current route with a note.
8. **Release and prove** (SPB-072): one minor release, release branch moved, docs and research notes updated; proven
   end to end in an interactive session on an 11.17 copy of Ameristar Orion X. Hands-off runs on 11.17 stay behind
   `--unproven` (as 11.15 does today) and get their own ticket.

## Acceptance criteria

- [x] SPB-067 to SPB-072 are done or cancelled with a reason.
- [x] A ticket on an 11.17 proof copy runs from plan to a pushed ticket branch with the suite's checks on.
- [x] Every PowerShell script the suite still has on 11.17 is one the connection has no route for (listed below).

## Notes

**Criteria evidence (2026-12-09).** (1) SPB-067 to SPB-072 done after Josh approved `planning/reviews/spb-066-evidence.html` ("approved, close all six"). (2) SPB-072's proof: a scripted session with Josh's wording took AOX-1117 on an 11.17 copy of Ameristar Orion X from branch to pushed commit `aa7c52c` with the hooks on. (3) The table below still holds after SPB-071/072: the scripts left on 11.17 (open/close, sp-merge pull/merge/abort, convert-ui, private-value) have no connection route. Released in 2.23.0 (`8457a7e`). Left open under this epic: SPB-074 (sign-in box), SPB-076 (hands-off runs on 11.17).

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

### Gate 1, approved 2026-12-09 (`planning/reviews/spb-066-gate-1.html`)

1. Commit and push through the connection on **11.15 and 11.17** (Claude still commits only where it does today, after approval).
2. **One release** with everything: 11.17 does what 11.15 does, plus layouts, snippets, Java actions, mappings and security over the connection.
3. Proven on the **11.17 throwaway copy and an 11.17 copy of Ameristar Orion X** (never the real checkout).

### Retro (2026-12-09, closed in an autonomous session)

- **What closed:** SPB-067 to SPB-072 (11.17 support, released in 2.23.0), SPB-074 (read-only sign-in box check before a connection commit) and SPB-076 (hands-off run proven on the 11.17 Ameristar proof copy, AOX-1176 pushed at f2b065d). 11.17.0 is in `PROVEN_VERSIONS` as of 2.24.0. Exercised against real input: Studio Pro 11.17.0 on `spb-072-proof\ameristar` (studio-box), the throwaway-1117 copy before it.
- **Surprises:** the version-control sign-in box is once per Windows user and covers every remote, not an 11.15 limit. It also can't be re-shown on demand, so the check's "present" case rests on stand-in windows (SPB-080). The signal was in SPB-072's notes. The hands-off run hit four small things no interactive session exercises: an unattended Workflow refusal, a fixed app port, a BOM in a manifest and a relative summaryFile. A hands-off proof earlier in the epic would have caught them.
- **Decision records:** `planning/decisions/` doesn't exist, so there's nothing to supersede.
- **Follow-ups filed:** SPB-079 (11.15 connection commit retry), SPB-080 (record the real sign-in box), SPB-081 (Gate 5 green when unit tests can't run), SPB-082 (proof workspace setup), SPB-083 (approval hook blocks plan reads), SPB-084 (untrusted workspace ignores allow list).
- **Ready going on:** non-empty (SPB-054, SPB-058, SPB-059, SPB-062, SPB-078). No next epic is queued.
