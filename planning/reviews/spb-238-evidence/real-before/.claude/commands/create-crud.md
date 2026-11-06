# Create CRUD

Build create/read/update/delete around an entity.

## Important: the MCP server cannot generate pages

This is a documented Mendix limitation, and it splits this command in two:

**What you can do** — domain model, microflows, security:
1. Entity + attributes + associations → see `/create-entity`.
2. Microflows (`ACT_` create/save, `ACT_` delete, `SUB_` helpers, `DS_` data sources) via
   `ped_get_schema` → `ped_create_document` → `ped_check_errors`.
3. Access rules and module-role mappings.

**What you cannot do** — new pages. Options, in order of preference:
- Josh creates the page skeleton in Studio Pro (or Maia does, in-app), then you shape it with
  `pg_read_page` → `pg_patch_page`.
- Copy an existing page that already matches the pattern, then patch it.

Never fake a page by writing files with `write_file`.

## Follow the existing patterns

Read a comparable set before building anything — `DataConnect` has 436 microflows with a clear
split: **`SUB_`** (259) for reusable subflows, **`ACT_`** (175) for user-triggered actions.
`ped_find_document` to locate a comparable one, `ped_read_document` to read its shape. Mirror the
error handling and commit behaviour you find there rather than inventing a new style.

## This is an integration app

Most "CRUD" here is really *mapping*: the record is created from, or pushed to, SAP. Before
writing a plain create/save pair, check whether the entity is part of an OData flow — if it is,
the real work is in the mapping and the `SUB_` that calls it, and a naive local create will
produce records SAP never hears about. `.ai-context/skills/odata-data-sharing.md` and
`json-structures-and-mappings.md` have the domain guidance.

## Related

`/create-entity`, `.ai-context/skills/patterns-crud.md`, `.ai-context/skills/write-microflows.md`.
