# Refresh Catalog

> **Indexes the `.mpr` on disk.** Refreshing while Studio Pro holds unsaved changes just
> re-indexes the old state. Only worth running once the change is on disk, and only when lint, a
> bulk query or `refs` / `callers` / `impact` is about to run, never by reflex
> (`mxcli-limits.md`). For current truth use `mcp__mendix__ped_find_document` /
> `ped_read_document`.

Rebuild the catalog database for querying project metadata.

## Commands

```sql
-- Fast mode (metadata only, ~5 seconds)
REFRESH CATALOG;

-- Full mode (includes activities, widgets, and strings FTS table)
REFRESH CATALOG FULL;

-- Source mode (includes full + MDL source FTS table)
REFRESH CATALOG SOURCE;

-- Force rebuild (ignores cache)
REFRESH CATALOG FULL FORCE;
```

## The guard refuses `mxcli exec`

The suite's command-write guard (`hooks/guard-exec.mjs`) refuses `mxcli exec` and every other
mxcli form that writes the model. `mxcli -p <app>.mpr -c "REFRESH CATALOG FULL"` leaves the model alone (it writes only mxcli's own catalog cache) and
goes through; if a run still refuses it, any command that needs a full catalog builds one:

```bash
mxcli search "anything" -q --format names >/dev/null   # forces a FULL catalog build
```

then lint again and check the catalog line says full mode. `lint-register.mjs --command` already
prints this search ahead of the lint, on one line, so running what it prints gives a full-mode run.

## When to Use

- After making changes to the project
- Before running catalog queries
- When exploring a new project
- Use FULL mode before using SEARCH command
- Use SOURCE mode for searching MDL definitions

## Example Queries After Refresh

```sql
-- Find entities
SELECT Name, AttributeCount FROM CATALOG.ENTITIES WHERE ModuleName = 'Sales';

-- Find microflows
SELECT QualifiedName, ParameterCount FROM CATALOG.MICROFLOWS WHERE Name LIKE '%Customer%';

-- Find pages
SELECT Name, WidgetCount FROM CATALOG.PAGES;

-- Full-text search (requires FULL mode)
SEARCH 'validation';

-- Raw FTS query on strings
SELECT * FROM CATALOG.STRINGS WHERE strings MATCH 'error';

-- Raw FTS query on source (requires SOURCE mode)
SELECT * FROM CATALOG.SOURCE WHERE source MATCH 'CREATE ENTITY';
```
