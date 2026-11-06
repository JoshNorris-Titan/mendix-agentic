# Skill: run-app

**Docker is retired on this project.** The app runs locally, started by Josh with **F5** in
Studio Pro — Jetty + HSQLDB, no container, no `mxcli docker`. Those commands are blocked by
`guard-exec.sh`.

## When to use this skill

When a change needs *behavioural* proof — data, microflow logic, an OData round-trip — rather
than structural proof. Structural changes are verified with `ped_read_document` /
`ped_check_errors` and need no running app at all.

## The rules

1. **You never press F5.** No run tool exists over MCP, and starting a second runtime against
   the same local database fights the one Studio Pro owns. Ask Josh to run it.
2. **F5 deploys the SAVED model.** The sequence that makes a behavioural test meaningful is:
   your MCP edits → `ped_check_errors` clean → Josh Ctrl+S → Josh F5 → then you verify. Testing
   before that measures the previous build.
3. **Schema changes may need a clean database.** Dropped/renamed entities or attribute type
   changes can make the local HSQLDB inconsistent; Studio Pro will prompt to synchronize on F5.
   That's Josh's call, not something to work around.
4. **A local run does not reach SAP by default.** The `ZMX_*_SRV` consumed services point at
   whatever the active configuration's constants say. Confirm with Josh which SAP environment
   (if any) a local run is wired to *before* concluding an integration is broken — an empty
   result is often an unconfigured endpoint, not a bug in the model.

## Where things live

| | |
|---|---|
| App URL | `http://localhost:8080` (default) |
| Admin (m2ee) API | `http://localhost:8090` (default) |
| Local database | `deployment/data/database/hsqldb` |
| Authoritative settings | Studio Pro → App Settings → **Configurations → Server** |

Confirm the ports and the admin password against Configurations before relying on them — they
are per-configuration and can differ from the defaults above.

## Verifying against the running app

```bash
mxcli oql --direct --host localhost --port 8090 --token '<m2ee-pass>' \
  --json "SELECT count(e.ID) FROM DataConnect.SomeEntity AS e"
```

`--direct` talks to the Mendix admin API over HTTP — no container, no direct DB connection.
See `verify-with-oql` for query patterns.

## If the app won't start

Read the error from Studio Pro's console — don't guess, and don't try alternate boot paths.
Common causes: a consistency error you introduced (run `ped_check_errors`), a port already held
by an earlier run, or a database that needs synchronizing after a schema change.
