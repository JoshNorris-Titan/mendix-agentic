# Create CRUD

Build create/read/update/delete around an entity.

## Important: the connection cannot generate pages

This is a documented Mendix limitation, and it splits this command in two:

**What you can do**: domain model, microflows, security.
1. Entity, attributes and associations: `create-entity.md`.
2. Microflows (`ACT_` create/save, `ACT_` delete, `DS_` data sources, `SUB_` helpers) via
   `ped_get_schema` → `ped_create_document` → `ped_check_errors`.
3. Access rules and module-role mappings.

**What you cannot do**: new pages. Options, in order of preference:
- Josh creates the page skeleton in Studio Pro (or Maia does, in-app), then you shape it with
  `pg_read_page` → `pg_patch_page`.
- Copy an existing page that already matches the pattern, then patch it.

Never fake a page by writing files with `write_file`.

## Follow the existing patterns

Read a comparable overview/detail pair before building anything: an established app has hundreds
of microflows and naming conventions of its own (prefixes like `ACT_/SUB_/DS_/NAV_`, in the
project's rules). `ped_find_document` to locate them, `ped_read_document` to read the shape.

Relevant skills (domain guidance valid, mxcli commands obsolete): `patterns-crud`,
`overview-pages`, `master-detail-pages`, `write-microflows`.

## Gate

`ped_check_errors` after each document, and again at the end. Report the output.
