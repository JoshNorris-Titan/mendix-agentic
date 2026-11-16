# Integrations: JSON, mappings, REST

Read this when the app sends or receives data from outside: a JSON structure, an import or export
mapping, a published or consumed REST service, a file upload, or a data import. Mechanics: read
Studio Pro's skills where they exist: `data-importer-common` for CSV/Excel import,
`database-connector-common` for external databases (both under `read_file /skills/<name>/SKILL.md`).
For JSON, mappings and REST there is no Mendix skill; get shapes from `ped_get_schema` each time.
This chapter holds the starter's rules, what MCP can and cannot author, and the outside-input checklist.

## JSON structures

`JsonStructures$JsonStructure` is a named document. Create it with a representative snippet;
Studio Pro derives the element tree.

```json
{"documents": [{"documentType": "JsonStructures$JsonStructure", "moduleName": "Main",
  "documentName": "JSON_Order",
  "documentContent": {"$Type": "JsonStructures$JsonStructure",
    "jsonSnippet": "{\"orderNumber\":\"A-100\",\"lines\":[{\"sku\":\"X1\",\"quantity\":2}]}"}}]}
```

**Version note (SPB-027, 2026-11-16).** This MCP route works on 11.15 only, and even there the read never shows the
element tree. On 11.12.6 and 11.12.2 MCP refuses JSON structures entirely: create, read, change and error check.
Until SPB-028 ships a route for every version, on 11.12.x hand Josh the sample to paste in Studio Pro; details in
`tested-limits.md` "JSON structures on three versions".

Use a real sample with every field present (nulls lose their type), arrays with one item, and no
real customer data or secrets in the snippet.

## Import and export mappings

- `ImportMappings$ImportMapping`: the constructor takes the name and `jsonStructure` (qualified
  name). Its element shape over MCP shows no mapping elements, so the field-to-attribute mapping
  may not be authorable. Create the document, read it back, and if the elements are not there,
  hand Josh the mapping table to finish in Studio Pro.
- `ExportMappings$ExportMapping`: the element shape exposes `rootMappingElements`,
  `jsonStructure` and `nullValueOption` (`LeaveOutElement` default, or `SendAsNil`). Choose the
  null option deliberately; the receiving system's contract decides.
- Import and export need different entity shapes. Import: arrays map straight to the item entity,
  which points to its parent. Export: the entities mirror the JSON, an array needs a container
  entity plus an item entity.
- Mapping entities are non-persistent and live in the integration's module. The flow that runs
  the import copies values into the real entities explicitly; never map an incoming payload
  straight onto stored entities. Object handling `find` / `find or create` needs a key; that key
  is the business key (`domain-model.md`).
- Export from stored data: build the non-persistent tree in a flow, or read through a view entity
  shaped like the payload (`view-entities-oql.md`).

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

## Outside-input checklist (reviewer, Gate 4)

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
