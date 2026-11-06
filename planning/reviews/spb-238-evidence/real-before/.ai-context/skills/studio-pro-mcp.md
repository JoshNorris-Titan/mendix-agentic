# Skill: studio-pro-mcp — authoring the model through Studio Pro

**Read this before your first model change in a session.** It replaces the MDL/`mxcli exec`
authoring path, which is blocked on this project (Mendix 11.12.2 + host mxcli v0.12.0).

## The contract

Studio Pro is **open** and hosts an MCP server at `http://localhost:7782/mcp` (Preferences →
AI → MCP Server). Every write you make goes into Studio Pro's **in-memory** model and shows up
live in its UI. Nothing touches the `.mpr` on disk until **Josh** presses Ctrl+S.

Consequences you must hold in your head the whole session:

| | |
|---|---|
| **You cannot save** | No save tool exists. Don't simulate one with `write_file`. |
| **You cannot run** | No run tool. F5 is Josh's. |
| **Disk reads are stale** | `mxcli`, catalog, `mx check`, `git diff` all show the last save. |
| **Errors are live** | `ped_check_errors` reads the in-memory model — it is the only validator that sees your edit. |
| **Undo is Ctrl+Z** | In Studio Pro. Hooks checkpoint the last *saved* state, not the live one. |

## Before the first tool call

1. Read the resource **`mendix://studio-pro/system-prompt`**. The server's own instructions say
   tools will be used incorrectly without it. It is not optional.
2. Call **`list_modules`** and confirm you see `DataConnect`, `DataConnect_UI` and the
   `ZMX_*_SRV` service modules. The MCP server belongs to a *Studio Pro instance*, not a project
   — it serves whatever that instance has open, and only one instance can hold port 7782. Josh
   routinely has several open. If you see `Main` / `Core` / `Titan_Theme` you are on **Titan
   Time**; other wrong targets are Purchasing, WebCoQuote, Release_2. Stop and tell Josh.

## The write cycle

```
ped_get_schema(<document type>)      # ALWAYS first — never hand-shape a payload from memory
ped_find_document / ped_read_document  # read the current shape of what you're changing
ped_update_document / ped_create_document / pg_patch_page
ped_check_errors                     # non-negotiable gate
```

- **`ped_get_schema` first, every time.** The schema is the contract for that document type;
  guessing produces payloads that are accepted and wrong.
- **`ped_read_document` before `ped_update_document`.** Update against what is actually there,
  not what you remember from a plan you wrote ten steps ago.
- **`ped_check_errors` after every write**, not just at the end of a ticket. Consistency errors
  compound, and the one that surfaces last is rarely the one that caused it.
- Prefer **updating** an existing document over recreating it. Recreating reassigns identity and
  silently breaks the pages, snippets and microflows that referenced it — the same trap
  `CREATE OR REPLACE` had in the MDL era. On DataConnect the broken reference may live in a
  *different app* that embeds this module, where you cannot see it fail.

## Tool map (17)

**Read** — `list_modules`, `ped_find_document`, `ped_list_folder`, `ped_read_document`,
`pg_read_page`, `ped_get_schema`
**Write** — `ped_create_document`, `ped_update_document`, `ped_create_module`, `pg_patch_page`,
`install_marketplace_module`
**Validate** — `ped_check_errors`
**Files / knowledge** — `read_file`, `write_file`, `glob`, `read_skill`,
`search_mendix_knowledge_base`

## Limits and their workarounds

- **Pages cannot be generated.** Documented Mendix limitation. To add a page: Josh builds a
  skeleton in Studio Pro (or Maia does, in-app), then you shape it with `pg_patch_page`.
  `pg_read_page` first — patching blind is how widgets get orphaned.
- **`install_marketplace_module` mutates the project wholesale.** Confirm with Josh first; it is
  not a reversible edit and the checkpoint only covers the last saved state. On a shared module
  this also drags a new dependency into every consuming app.
- **`write_file` bypasses your normal file tooling.** For non-model files (Java, JS, styling)
  prefer Claude Code's own Read/Edit/Write — they're diff-visible and hook-guarded. Use the MCP
  `write_file` only when the file must be written from Studio Pro's side.
- **Web fetches initiated over MCP need approval inside Studio Pro** — they will appear to hang
  until Josh clicks. Don't retry; ask.

## Integration surfaces on this project

- **The published OData service** (`DataConnect` has exactly 1). Read it back with
  `ped_read_document` after any change to it or to an entity it exposes, and state in the handoff
  whether the exposed contract changed. Removing or renaming an exposed member breaks consumers.
- **`ZMX_*_SRV` consumed services** mirror SAP metadata and are regenerated from it — hand-edits
  there get overwritten. Fix the mapping in `DataConnect` instead, unless SAP's contract moved.
- **Mappings and JSON structures** — see `json-structures-and-mappings` and `odata-data-sharing`
  for the domain guidance; apply it through `ped_*`, not the MDL commands those skills show.

## When the server is gone

If tools start failing, Studio Pro was closed or restarted. The server dies with it. Re-check
`list_modules` before doing anything else — and re-confirm the port, since Preferences can
change it and a second instance won't get 7782.

## Verifying behaviour without Docker

The Docker workflow is retired. Data/logic verification runs against the app Josh starts with
**F5** (local Jetty + HSQLDB, no container):

```bash
mxcli oql --direct --host localhost --port <admin-port> --token '<m2ee-pass>' --json "SELECT ..."
```

Admin port and password come from **App Settings → Configurations → Server**. This queries the
*running* app, so it reflects the model as of the last F5 — not your unsaved edits.
See `verify-with-oql` and `run-app`.
