# mxcli Fallback — reading what the MCP server can't

> **MCP first, always.** The Studio Pro MCP server holds the **live** model, including edits made
> this session. `mxcli` reads the **`.mpr` on disk**, which is whatever Josh last saved. Reach for
> mxcli only when MCP genuinely can't answer the question — then say so, and say the answer is
> "as of last save".

## The decision rule

1. Can `ped_read_document` / `pg_read_page` / `ped_list_folder` answer it? → **use MCP.** Done.
2. Did MCP fail, or is Studio Pro closed (port 7782 refuses)? → **mxcli**, with the staleness caveat.
3. Is it a *write*? → **MCP only.** Every mxcli disk-write form is blocked by `guard-exec.sh`
   (mxcli here is v0.12.0, the model is 11.12.2; v0.12.0 writes produce a model 11.12 refuses to
   load and `mxcli check` does not catch it).

Never *start* at mxcli because it's convenient. Starting there is how a stale read gets reported
as current truth.

## Gap table — when mxcli is the right channel

| Question | Why MCP falls short | Command |
|---|---|---|
| **Callers / callees of a microflow** | MCP has no call graph | `mxcli callers DataConnect.SUB_X` / `mxcli callees DataConnect.SUB_X` |
| **Blast radius of a change** | no reverse-reference index — and on a shared module this is the question that matters | `mxcli impact DataConnect.SomeEntity` |
| **Who uses this element** | same | `mxcli context DataConnect.SomeEntity` — but read *Catalog caveat* below |
| **Sweep across 436 microflows / 167 pages** | MCP reads one document per call | `mxcli show microflows DataConnect`, `mxcli search "pattern"` |
| **Read a snippet's structure** | `pg_read_page` takes `moduleName` + `pageName` only — no snippet equivalent. Try `ped_read_document` with `Pages$Snippet` first. | `mxcli describe snippet <Module>.SNIP_X` |
| **List snippets in a module** | no `pg_list_snippets` | `mxcli show snippets <Module>` |
| **Convention lint** | not an MCP concern | `mxcli lint` (rules in `.claude/lint-rules/`) |
| **Query a *running* app's data** | MCP reads the model, not the database | `mxcli oql --direct --host localhost --port <admin-port> --token <pass> --json "…"` |
| **What changed on disk since a commit** | MCP has no git view | `mxcli diff-local --ref HEAD` (see `/diff-local`) |
| **Studio Pro is closed** | no server at all | any read above — and say Studio Pro was closed |

Note: `DataConnect` and `DataConnect_UI` define **no snippets of their own** — the snippet rows
above matter only for the marketplace modules (WorkflowCommons, Email_Connector, MxModelReflection…).
The everyday use of mxcli here is the **call graph and impact** across 436 microflows, which is
exactly what a shared module needs before a change.

## Invocation

```bash
export MPR="DataConnect.mpr"          # set once per session; cwd is the project root
mxcli -p "$MPR" -c "SHOW MODULES"
mxcli -p "$MPR" -c "DESCRIBE MICROFLOW DataConnect.SUB_X"
mxcli -p "$MPR" impact DataConnect.SomeEntity
```

Quote the `-p` value and every MDL identifier. `-p` can be omitted when the cwd is the project
root. `--json` is available on most read commands and is easier to assert against than the table
output.

## Integration-specific reads

```bash
# The published OData service and what it exposes — the contract other apps depend on
mxcli -p "$MPR" -c "SHOW PUBLISHED ODATA SERVICES IN DataConnect"

# Everything that touches an entity before you change it
mxcli -p "$MPR" impact DataConnect.SomeEntity

# Find the mapping/microflow that handles a given SAP field
mxcli -p "$MPR" search "MATNR"
```

Prefer `ped_read_document` on the service document when Studio Pro is open — it is live, and the
service contract is the one thing you least want to read a stale copy of.

## Caveats that will bite

- **Staleness.** Everything above reads the last save. If anything was edited via MCP this session
  and not saved, these commands describe the *previous* state. Report the channel with the finding.
- **Catalog caveat.** `context`'s "Used By" lists, `refs`, and `search` are answered from a cached
  catalog, not from source. A negative result ("nothing uses this") from an unrefreshed catalog is
  **not evidence** — run `REFRESH CATALOG SOURCE` (see `/refresh-catalog`) first. On a shared
  module, "nothing uses this" is never fully knowable from here anyway: consumers live in other
  repos.
- **`refs` exits 255 on no matches.** A non-zero exit here means "found nothing", not "failed".
  Don't retry it or report it as an error.
- **First call is slow.** A cold run builds the catalog across 30 modules. Subsequent calls hit
  the cache and are fast.
- **Delegate big dumps.** `SHOW MICROFLOWS IN DataConnect` is 436 rows. Send it to a subagent and
  keep the conclusion, not the listing.

## What stays blocked

`mxcli exec`, `rename`, `init`, `widget init`, `docker`, and any `-c` carrying
CREATE/ALTER/DROP/GRANT/REVOKE/DELETE/INSERT/REPLACE/EXECUTE SCRIPT. The hook exits 2 with an
explanation. If you need to *change* something, that is `ped_update_document` / `pg_patch_page`
through MCP, then `ped_check_errors` — not this skill.
