# Create an entity

Add an entity to the domain model over the connection.

## Steps

1. `mcp__mendix__list_modules`: confirm the connection is this project's app (its modules are
   `identity.modules`) and pick the target module.
2. `mcp__mendix__ped_get_schema` for the domain model / entity type. **Never** shape the payload
   from memory.
3. `mcp__mendix__ped_read_document` on the module's domain model: match the conventions already
   there (naming, attribute types, associations, delete behaviour).
4. `mcp__mendix__ped_update_document` (or `ped_create_document` for a new document) to add the
   entity, its attributes and its associations. One add per array per call (tested limits:
   several land in reverse order).
5. `mcp__mendix__ped_check_errors`: must come back clean.
6. Read the model back: `ped_read_document` shows the entity with exactly the attributes and types
   intended. Show that output as evidence.

## Conventions the suite's rules check (`lint.md`)

- Booleans read as a question or state (CONV001); no default values (CONV002).
- No calculated attributes (CONV017), event handlers (CONV016) or validation rules (CONV015):
  that logic belongs in microflows.
- Security: entity access needs XPath constraints (CONV007, SEC rules); create and delete rights
  are restricted (CONV006).

A project's own rules win where they differ; a rule it turned off is in its lint register.

## Security caution

Tools that reconcile module security (rewrite a module's access rules as a whole) have silently
deleted existing grants, anonymous-role ones especially. If the change touches access rules, read
the module's existing grants first and check every one survived afterwards, or have Josh set the
access rules in Studio Pro. An access rule inside a new entity's `add` is silently dropped; add
rules in their own `add` (`studio-pro-authoring/reference/security.md`).

## Related

`create-crud.md` for the microflows and pages around the entity.
