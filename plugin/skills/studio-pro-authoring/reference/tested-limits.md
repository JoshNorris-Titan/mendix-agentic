# Tested limits of the Studio Pro connection

Read this when a fact elsewhere is tagged with a Studio Pro version, after a Studio Pro
upgrade, or when the connection behaves differently from what a chapter says. Each row says
what was tested, on which version, how, and the result. Re-run after every upgrade:
`scripts/probe-readonly.mjs` for the read-only rows; the write rows need Josh's approval
because they create documents in a throwaway module.

## Studio Pro 11.15.0 — Ameristar Orion X POC, 2026-10-22

### Tools

16 tools: `execute_handler`, `glob`, `list_modules`, `ped_check_errors`, `ped_create_document`,
`ped_create_module`, `ped_find_document`, `ped_get_schema`, `ped_list_folder`,
`ped_read_document`, `ped_update_document`, `pg_patch_page`, `pg_read_page`, `query_handlers`,
`read_file`, `write_file`.

Against 11.12.2 (17 tools): `execute_handler` and `query_handlers` are new;
`install_marketplace_module`, `read_skill` and `search_mendix_knowledge_base` moved behind
`execute_handler` as handlers.

Handlers (`query_handlers` list): `batch_translate`, `check_translation_status`,
`find_text_usages`, `install_marketplace_module`, `list_text_containers`, Marketplace component
search, `mendix_app` (run / stop / status), `reset_translations`, `search_mendix_knowledge_base`,
`vc_commit`, `vc_push`. The starter blocks `vc_*` and asks before `mendix_app` run/stop.

`ped_check_errors` takes `filters: {documentType, documentNamePrefix, severities}` and
`pagination`; 11.12.2 took `documents: [{documentType, documentName}]`. Returns
`No errors found.` when clean.

### Read-only results

| What | Result |
|---|---|
| Studio Pro skills over the connection | 21, at `/skills/<name>/SKILL.md`: oql-select, version-control, workflow-update, workflow-common, microflow-common, microflow-expressions, microflow-xpath, microflow-unit-testing, validation-microflow, send-email-common, database-connector-common, javascript-action, page-gen-common, glyph-icons, theming, design-properties, navigation, document-template, data-importer-common, folder-structure, writing-skills. `data-importer-common` returned empty once. |
| Version-control state | `/version-control/status.json`, `commits.json`, `changes.json` readable. |
| Snippets | `ped_find_document` → `Unknown document type 'Pages$Snippet'`. A constructor schema exists; creating one is untested. |
| Layouts | `ped_find_document` → `No API registered for unit type 'Pages$Layout'`. Not reachable. |
| Nanoflows | `Unknown document type 'Microflows$Nanoflow'`. Not reachable; round-trip still needed. |
| Project settings, project security, navigation | Readable with `ped_read_document` (document name omitted). Writes untested. |
| Settings found | `RuntimeSettings.useOQLVersion2` (on in the fresh app), `scheduledEventTimeZoneCode` (default `Etc/UTC`), `ProjectSecurity.strictMode` (default true), `securityLevel` (default `CheckNothing`). |
| Access rule constructor | `defaultMemberAccessRights` defaults to `ReadWrite` on create, `None` on read. Always send `None`. |
| Port | Bound 7790 exactly as set in Preferences; the 11.13+ automatic fallback did not come into play. |

### Write results

Pending Josh's approval (2026-10-22): module create; microflow create + filtered error check;
whether a write saves itself (version-control changes and disk, without Ctrl+S); snippet and
layout create; removing a module role and an access rule; Undo after a write (Josh).

## Studio Pro 11.12.2 — Titan Time (carried over, not re-tested)

- A write that times out at 30 s still lands.
- Ctrl+Z in Studio Pro does not undo a connection write.
- Access can be added but never reduced.
- Array adds can land in reverse order (11.15's tool description now says same-path index
  operations are handled server-side).
- Pages created without a folder land at the module root.
