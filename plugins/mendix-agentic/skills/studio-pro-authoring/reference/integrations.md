# Integrations: JSON, mappings, REST

Read this when the app sends or receives data from outside: a JSON structure, an import or export
mapping, a published or consumed REST service, a file upload, or a data import. Mechanics: read
Studio Pro's skills where they exist: `data-importer-common` for CSV/Excel import,
`database-connector-common` for external databases (both under `read_file /skills/<name>/SKILL.md`).
For JSON, mappings and REST there is no Mendix skill; get shapes from `ped_get_schema` each time.
This chapter holds the starter's rules, what MCP can and cannot author, and the outside-input checklist.

## JSON structures

`JsonStructures$JsonStructure` is a named document: a sample message and the element tree Studio Pro derives from it.
**Never create, read or change one over MCP.** On 11.12.x MCP refuses them outright, and on 11.15 it creates one but
never shows the fields back, so nothing can check what was made. On every version use the autonomous scripts'
`json.mjs` (SPB-028), which builds the tree with Studio Pro 11.15's own rules and writes and reads it through the
model service:

```
node <scripts>/json.mjs create Main.JSON_Order order-sample.json   # prints every field it made
node <scripts>/json.mjs update Main.JSON_Order order-sample-v2.json # fields added and removed, and the mappings using it
node <scripts>/json.mjs show Main.JSON_Order
```

- **The model service has to be on.** It runs only when the suite opened Studio Pro (`open-studio-pro.ps1` or
  `open-app.ps1`, with `autonomous.app` and `autonomous.modelPort` set). If Studio Pro was opened by hand: when it has no unsaved work, close it and reopen it
  through the suite; when it has unsaved work, ask Josh first (Josh's rule, 2026-11-16). Never fall back to MCP.
- **The sample decides the types.** Use a real sample with every field present and a real value: `json.mjs` refuses
  nulls, empty lists, a list of plain values with more than one type, and list items that disagree on a field's type.
  A list may hold several items: their fields are merged, as Studio Pro does. No real customer data or secrets in the sample.
- **After `update`, check every mapping it names.** Removed fields break mappings that used them.
- **Error check:** `mx check`. On 11.12.x Studio Pro's own error check doesn't know JSON structures and says
  "No errors found" whatever is there.
- Names follow Studio Pro: PascalCase, list items singular (`lines` → `Line`, `people` → `Person`, `status` →
  `StatusItem`), reserved words prefixed (`id` → `_id`), repeated object names numbered (`Item`, `Item_2`).
  Date-times with an offset (and `/Date(ms+hhmm)/`) are stored in the PC's time zone, as Studio Pro does; a date that
  doesn't exist (Feb 30, hour 24) stays text.

## Import and export mappings

**On 11.17 and 11.18 mappings go over the connection** (create, then `selectAllElements` and `mapAutomatically` with
`call-method`), and so do JSON structures: `studio-pro-11.17.md`, *JSON structures and mappings*. Automatic
mapping also creates entities in the domain model. `json.mjs mapping` below is for a connection with the `ped_*` tools.

**Never over MCP**: on every version (11.15 included) MCP refuses mapping documents ("cannot be created", "Unknown
document type"). Use `json.mjs mapping` (SPB-029), which works through the model service on 11.12.6, 11.12.2 and 11.15:

```
node <scripts>/json.mjs mapping Main.JSON_Order --import Main.IMM_Order --export Main.EMM_Order
```

It does what Studio Pro's "Map automatically" does: one **non-persistent** entity per object and per list of plain
values (holding a `Value` attribute), an attribute per field, an association from each child to its parent, then the
mappings on them, all read back (attribute types, non-persistent, association direction, every link). The top entity is named after the structure without `JSON_` (`--root` to change it);
`--module` puts the entities elsewhere. Every name is checked before anything is written, and if a later step fails, what the call made is removed again.
The import and export mappings can come in separate calls: a second call reuses the entities when they are exactly
the set this structure needs, and refuses when they differ. Field and entity names that Mendix reserves (Java keywords,
`id`, `type`, `owner`, ...) get an underscore after them (`Id_`, `Class_`). It refuses a list at the top and a list of
lists (map those by hand in Studio Pro).

- The flow that runs the import copies values into the real entities explicitly; never map an incoming payload
  straight onto stored entities. Export from stored data: build the non-persistent tree in a flow, or read through a
  view entity shaped like the payload (`view-entities-oql.md`).
- Object handling: import creates every object. If an incoming object must update an existing one, change that
  element to Find with a key by hand afterwards (the business key, `domain-model.md`). Export's top object comes from
  the parameter; the rest are found over their associations.
- Export `nullValueOption` is `LeaveOutElement`; set `SendAsNil` when the receiving system's contract wants nulls.
- **Check with `mx check`, never Studio Pro's own check.** That passed every broken mapping tried, on 11.12.6 and 11.15,
  and a mapping that doesn't exist; `mx check` caught each one (`tested-limits.md`).
- The rules (mx check): in an import mapping a list leaves out its own level and its items sit under the parent; in an
  export mapping a list keeps its level, unmapped. Export objects may not use `Create`, and only one may come "from
  the parameter". A single nested object's association is owned by the parent (`Order_Customer`); a list item owns
  its association to the parent (`Line_Order`).

## Published REST

`Rest$PublishedRestService` (no constructor; the element shape is used): `path`, `version`,
`authenticationTypes` (`Basic`, `Session`, `Microflow`, `Guest`, `None`),
`authenticationMicroflow`, `allowedRoles`, `resources` with operations, `corsConfiguration`.

- `authenticationTypes` never includes `None` or `Guest`. Use `Microflow` (custom token check) or
  `Basic` for system-to-system, `Session` only for the app's own front end.
- `allowedRoles` lists only the module role meant for the caller (a dedicated API role, not
  `User`). Each operation's flow has the same role and applies entity access, or checks rights
  itself if it must not.
- CORS: allowed origins come from a constant, never `*` with authentication.
- Every operation validates its input in a flow before writing anything and returns a plain error
  (no stack traces, no internal IDs).

## Consumed REST

`Rest$ConsumedRestService`: `baseUrl`, `authenticationScheme`, `operations`. Or call REST from a
flow with a Call REST action and a mapping.

- Base URL and credentials come from **constants that ship blank** and are set and masked in the
  Portal. No real secret in the model, in a run configuration, or in a JSON snippet.
- Set a timeout on every call; handle the error path (log, return a clear message, no retry loop
  without a cap).
- Treat every response as outside input: map into non-persistent entities, validate, then copy.

## Outside-input checklist (Code Reviewer)

For every published service, upload, import and token link:

1. **Authentication.** No `None`/`Guest`; tokens checked on the server, hashed, expiring.
2. **Allowed roles.** The narrowest module role; operation flows carry the same role.
3. **Documentation endpoints restricted.** `/rest-doc/` (and `/odata-doc/`, `/ws-doc/` if used)
   are blocked by path-based access restrictions in the Portal for production environments.
4. **Uploads constrained.** A FileDocument specialization per use, row-constrained access, file
   size and type limits on the upload widget, and the type checked again in the commit flow.
5. **Input validated** in a flow before any commit; lengths match the attribute lengths.
6. **Bulk input in batches** (500-1,000 per transaction, through a task queue), never one huge
   transaction, never inside after-startup.
7. **No secrets in the model.** Credential constants blank; set in the Portal.
8. **Logged without sensitive data.** Log the request ID and outcome, not payloads with personal
   data or tokens.

## Traps

- A JSON snippet edited later regenerates the element tree; mappings that used removed elements
  break. Re-check every mapping that uses the structure.
- Published service paths are public contracts; renaming a resource or attribute is a breaking
  change. Version instead.
