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
| **Read a snippet's structure** | `pg_read_page` takes `moduleName` + `pageName` only — there is no snippet equivalent. Try `ped_read_document` with `Pages$Snippet` first; fall back here if it errors. | `mxcli describe snippet PurchaseApprovals.SNIP_Example` |
| **List snippets in a module** | no `pg_list_snippets` | `mxcli show snippets PurchaseApprovals` |
| **Who uses this snippet / element** | MCP has no reverse-reference index | `mxcli context PurchaseApprovals.SNIP_Example` — but read *Catalog caveat* below |
| **Callers / callees of a microflow** | same — no call graph | `mxcli callers PurchaseApprovals.ACT_X` / `mxcli callees PurchaseApprovals.ACT_X` |
| **Blast radius of a change** | same | `mxcli impact PurchaseApprovals.SomeEntity` |
| **Sweep across ~289 microflows / 99 pages** | MCP reads one document per call | `mxcli show microflows PurchaseApprovals`, `mxcli search "pattern"` |
| **Convention lint** | not an MCP concern | `mxcli lint` (rules in `.claude/lint-rules/`) |
| **Query a *running* app's data** | MCP reads the model, not the database | `mxcli oql --direct --host localhost --port <admin-port> --token <pass> --json "…"` |
| **What changed on disk since a commit** | MCP has no git view | `mxcli diff-local --ref HEAD` (see `/diff-local`) |
| **Studio Pro is closed** | no server at all | any read above — and say Studio Pro was closed |

## Invocation

```bash
mxcli -p "Purchasing.mpr" show snippets PurchaseApprovals
```

`-p` can be omitted when the cwd is the project root. `--json` is available on most read commands
and is easier to assert against than the table output.

## Caveats that will bite

- **Staleness.** Everything above reads the last save. If anything was edited via MCP this session
  and not saved, these commands describe the *previous* state. Report the channel with the finding.
- **Catalog caveat.** `context`'s "Used By Pages", `refs`, and `search` are answered from a cached
  catalog, not from source. A search for something demonstrably in use can still return **"No
  matches found"** if the catalog was built without source indexing. Run `REFRESH CATALOG SOURCE`
  (see `/refresh-catalog`) before trusting a *negative* usage result, and never report "nothing
  uses this" off an unrefreshed catalog.
- **`refs` exits 255 on no matches.** A non-zero exit here means "found nothing", not "failed".
  Don't retry it or report it as an error.
- **First call is slow.** A cold run builds the catalog across every module in the project.
  Subsequent calls hit the cache and are fast.
- **Delegate big dumps.** `describe snippet` or `describe microflow` on a large element is
  hundreds of lines. Send it to a subagent and keep the conclusion, not the listing.

## What stays blocked

`mxcli exec`, `rename`, `init`, `widget init`, `docker`, and any `-c` carrying
CREATE/ALTER/DROP/GRANT/REVOKE/DELETE/INSERT/REPLACE. The hook exits 2 with an explanation. If you
need to *change* a snippet, that is `pg_patch_page` / `ped_update_document` through MCP, then
`ped_check_errors` — not this skill.
