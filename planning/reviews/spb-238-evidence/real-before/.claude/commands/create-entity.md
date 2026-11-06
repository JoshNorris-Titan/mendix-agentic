# Create Entity

Add an entity to the domain model through the Studio Pro MCP server.

## Steps

1. `mcp__mendix__list_modules` — confirm you're pointed at this app (`DataConnect`,
   `DataConnect_UI`, `ZMX_*_SRV`) and pick the target module.
2. `mcp__mendix__ped_get_schema` for the domain-model / entity document type. **Never** shape
   the payload from memory.
3. `mcp__mendix__ped_read_document` on the module's domain model — match the conventions already
   there (naming, attribute types, associations, delete behaviour).
4. `mcp__mendix__ped_update_document` (or `ped_create_document` for a new document) to add the
   entity, its attributes and its associations.
5. `mcp__mendix__ped_check_errors` — must come back clean.
6. Verify by reading the model back: `ped_read_document` should show the entity with the exact
   attributes and types you intended. Show that output as evidence.

## Conventions this project enforces (see `/lint`)

- Booleans read as a question or state (`conv001`), no default values (`conv002`).
- No calculated attributes (`conv017`), no event handlers (`conv016`), no validation rules
  (`conv015`) — that logic belongs in microflows.
- Security: entity access needs XPath constraints (`conv007`, `sec_*`); create/delete rights are
  restricted (`conv006`).

## Where the entity belongs

- **`DataConnect`** — the integration core. Almost always the right module.
- **`ZMX_*_SRV`** — consumed SAP OData service definitions. **Don't add entities here.** They are
  regenerated from SAP metadata and your entity will vanish on the next refresh. If SAP exposes
  something new, refresh the service; then map it in `DataConnect`.

## Shared-module caveat

DataConnect is embedded in other apps. Adding an entity is safe. What is **not** safe without
saying so first:

- exposing it through the **published OData service** — that extends a contract other apps
  consume, and removing it later is breaking;
- adding a **required** attribute or a delete behaviour on an *existing* entity, which changes
  runtime behaviour for every consumer.

State which of these your change does at handoff, or state that it does neither.

## Related

`/create-crud` for the microflows around it; `.ai-context/skills/mdl-entities.md` and
`generate-domain-model.md` for the domain guidance (apply it via `ped_*`, not the MDL commands
those skills show).
