# Create Entity

Add an entity to the domain model through the Studio Pro MCP server.

## Steps

1. `mcp__mendix__list_modules` — confirm you're pointed at the Sales app and pick the
   target module.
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

## Security caveat

External tools reconciling module security have been known to silently delete existing grants
(especially Anonymous-role ones). If your change touches access rules, verify the existing grants
survived — or have Josh set the access rules in Studio Pro directly.

## Related

`.ai-context/skills/studio-pro-mcp.md` (write cycle), `generate-domain-model`, `mdl-entities`
(domain guidance still valid; their mxcli write commands are not), `manage-security`.
