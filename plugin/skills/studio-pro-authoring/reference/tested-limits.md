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
| Project settings, project security, navigation | Readable with `ped_read_document` (document name omitted). Writes work: time zones, after-startup flow, constant overrides, security settings, menu items and role-based home pages were all written on Ameristar Orion X. |
| Settings found | `RuntimeSettings.useOQLVersion2` (on in the fresh app), `scheduledEventTimeZoneCode` (default `Etc/UTC`), `ProjectSecurity.strictMode` (default true), `securityLevel` (default `CheckNothing`). |
| Access rule constructor | `defaultMemberAccessRights` defaults to `ReadWrite` on create, `None` on read. Always send `None`. |
| Port | Bound 7790 exactly as set in Preferences; the 11.13+ automatic fallback did not come into play. |
| Theme files | `/theme/web/login.html` and `themesource/*/public/*` are readable with `read_file` but not listed by `glob`; a fresh app has no `index.html`. Writing them is untested. |
| New module | Comes with `web/main.scss` and `settings.json` at once. |
| Page layout | A page read shows `layout` as a plain string (`Module.Layout`) with content in `slot: "Main"`. Replacing it by patch is untested. |
| App icon | A fresh app's `appIcon` points at `Atlas_Core.Content.Mendix`. |
| Theme compile | The starter's theme with every optional Atlas switch on compiles with 11.15.0's bundled Sass (958 KB → 595 KB); Data Widgets' styles unchanged. |
| Widget HTML | No core widget's HTML changed between 11.12.2 and 11.15.0; only ScrollContainer's key event (keyup → keydown). |

### Write results (approved by Josh; module `ZZ_ConnTest`, `scripts/probe-writes.mjs`)

| What | Result |
|---|---|
| Create a module | Works (`ped_create_module`, 1.4 s). |
| Create a microflow, then a check filtered by `documentNamePrefix` | Works; `No errors found.` A start → end flow with `$id(/objects/n)` references is accepted. |
| **Does a write save itself?** | **Yes.** With no Ctrl+S, the `.mpr` timestamp moved to the write time, five new unit files appeared under `mprcontents/`, `git status` showed 9 changed files, and `/version-control/changes.json` listed the new documents as Added. Disk matches the live model after every write. |
| Create a snippet | Refused: `Document type 'Pages$Snippet' cannot be created`. |
| Create a layout | Refused: `Document type 'Pages$Layout' cannot be created`. |
| Add, then remove, a module role | Both work; the role is gone on read-back. |
| Access rule inside a new entity's `add` value | **Silently dropped**: the entity is created with no access rules and the call reports success. Add rules with a separate `add` on `/entities/<i>/accessRules`. |
| Add, then remove, an access rule | Both work; the rule is gone on read-back and the module checks clean. Access **can** be reduced on 11.15. |
| Run, status, stop the app (`mendix_app`) | All work. `run` returned at once with the URL; `status` reported `running: true` after ~90 s on a first run (database created, 610 sync commands) while the log was still at "Synchronizing model objects" and the page did not yet answer. Treat `running: true` as "started", and wait for the app to answer before using it. `/app-logs/app.log` was readable while it ran on the test app, but empty on Ameristar Orion X (below). `stop` returned "App stopped successfully." |
| Undo after a write | Not tested (Josh declined). |
| Create a Java action | Refused: `Document type 'JavaActions$JavaAction' cannot be created` (Ameristar Orion X, 2026-10-22). |
| Change a Java action's definition | Refused: `Document type JavaActions$JavaAction is read-only`. Reading works. Return type, type parameters and parameters are Josh's Studio Pro step. |
| Rename a user role | Refused: `Element type does not support renaming`. Add a new role instead. |
| Several adds to one array in one call | Land in **reverse** order (entities, associations, template arguments, constant overrides, user roles), and `$id(/entities/N)` in the same call resolves against the reversed array. One add per array per call: `microflows.md`, `domain-model.md`. |
| Entity access after adding rules over the connection | "Entity access is out of date" until Josh clicks Update security in the domain model editor; no tool or handler does it. The rules had listed only the entity's own members. Sending a member access for every member should avoid it (`security.md`; unverified on 11.15). |
| Timeout landing anyway | **Yes.** An 11-flow `ped_create_document` and a Marketplace install both timed out and had landed (Ameristar Orion X). Re-read and classify; create at most 4 documents per call. |

### Seen during the first setup run (Ameristar Orion X, 2026-10-22)

| What | Result |
|---|---|
| Page → microflow parameter mapped through the data view (`variable: {widget}`) | Accepted, then "arguments … need to be refreshed". `expression: "$currentObject"` works (`pages.md`). |
| `DS_` flow with entity access on, writing the holder's read-only `TotalCount` | Error check clean; fails at runtime, seen only in the browser console. Run it with entity access off (`grid-tables.md`). |
| Nested values in one add | Dropped or refused: a `ConstantValue` override's `sharedOrPrivateValue` is silently dropped (`app-settings.md`); log template arguments inline are refused ("node must be JsonValue"); a retrieve's custom `range` in the same op is refused (`expressions-and-errors.md`, `microflows.md`). Set the shell, then the nested part in its own op. |
| `None` member access on a non-persistent entity | Invalid; Studio Pro flags the rule (`security.md`). |
| Cross-module association to `System` | Must keep owner `Default`. |
| Index attribute | Stored as an id; send `$id(...)`, not the qualified name the schema text asks for (`domain-model.md`). |
| Menu item caption | A plain string in the `Menus$MenuItem` constructor, not a `Texts$Text` (`navigation.md`). |
| **Stale `ped_check_errors`** | The same `Check ID: N` came back after later writes (IDs 6, 7, 23), with false errors and false clean results. It cleared when Studio Pro went idle or a dialog was closed. Treat an unchanged check ID after a write as no verdict: wait, re-check, and after two tries park the document (`scripts/check-all.mjs`, `scripts/park.mjs`). |
| `mendix_app run` | Twice returned without starting a build. Retry once if no fresh build appears; `scripts/app-run.mjs` does this. |
| App port | Moved from 8080 to 8081 when 8080 was taken, without saying so. Read the real port before calling the app (`scripts/app-run.mjs` prints `URL=`). |
| `/app-logs/app.log` | Empty over the connection for the whole run, so start-up log lines could not be confirmed. |
| Create a layout, snippet or scheduled event | Refused (layouts and snippets above; scheduled events the same). Josh's Studio Pro step. |
| Read a scheduled event | Not reachable over the connection. Read the unit from disk with `scripts/read-unit.mjs`. |
| Java action create and update | Both refused (above). Reading works. Definitions are Josh's (`java-actions.md`). |
| Move or delete a document | No tool for either. Josh's Studio Pro step. |

Clean-up: the connection has no delete tool. Josh deletes `ZZ_ConnTest` in Studio Pro; on
11.15 that deletion is on disk at once too, and nothing was ever committed.

## Studio Pro 11.12.2 — Titan Time (carried over, not re-tested)

- A write that times out at 30 s still lands.
- Ctrl+Z in Studio Pro does not undo a connection write.
- Access can be added but never reduced. **No longer true on 11.15.0** (see above).
- A write stays in memory until Josh's Ctrl+S. **No longer true on 11.15.0**: writes save
  themselves.
- Array adds can land in reverse order (11.15's tool description now says same-path index
  operations are handled server-side).
- Pages created without a folder land at the module root.
