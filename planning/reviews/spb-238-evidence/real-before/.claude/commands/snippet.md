# Read a Snippet

> **Reads the `.mpr` on disk — the last save.** If a snippet was edited through MCP this session
> and not saved, this shows the *previous* version. Say which it is when you report. Live truth for
> a snippet is `mcp__mendix__ped_read_document` with documentType `Pages$Snippet`; this command is
> the fallback for when that isn't available (it errors, or Studio Pro is closed).

Read a snippet's structure. `pg_read_page` takes a **page** name only, so snippets have no direct
MCP page-tool equivalent — mxcli covers the gap.

**Note for this project:** `DataConnect` and `DataConnect_UI` define **no snippets of their own**.
This command is for the marketplace modules that do — `WorkflowCommons` (84), `Email_Connector`
(33), `MxModelReflection` (12), `XLSReport` (6), `Encryption` (4) — which you'd normally read to
understand behaviour, not to change it.

**Argument:** a qualified snippet name, e.g. `Email_Connector.Snippet_Email`. With no argument,
list them for a module.

## Commands

```bash
export MPR="DataConnect.mpr"

# No argument: what snippets exist in a module (folder + parameter count)
mxcli -p "$MPR" show snippets Email_Connector

# The main one: full widget tree in readable MDL
mxcli -p "$MPR" describe snippet Email_Connector.Snippet_Email

# Definition + which pages use it
mxcli -p "$MPR" context Email_Connector.Snippet_Email

# Machine-readable, easier to assert against
mxcli -p "$MPR" --json describe snippet Email_Connector.Snippet_Email
```

## What `describe snippet` gives you

The header carries the parameter and folder, then the nested widget tree — layout grids,
containers, data views with their datasource microflows, `ContentParams`, `DesignProperties`, and
explicit widget names.

## Rules

- **Delegate the dump.** A large snippet runs to hundreds of lines. Send `describe` to a subagent
  and keep the answer, not the tree — unless Josh asked to see the structure.
- **Don't trust a negative usage result.** `context`'s "Used By Pages" and `mxcli search` come from
  a cached catalog that is built without source indexing by default, and will report *nothing* for
  a snippet that is genuinely in use. Run `REFRESH CATALOG SOURCE` (`/refresh-catalog`) before
  reporting "no page uses this".
- **`mxcli refs` exits 255 when it finds nothing.** That is an empty result, not a failure.
- **Editing a marketplace snippet is almost always wrong.** It gets overwritten on the next module
  update. If you genuinely need to, it goes through MCP (`pg_patch_page` / `ped_update_document`
  → `ped_check_errors`) and gets flagged loudly at handoff.

Deeper reference: `.ai-context/skills/mxcli-fallback.md`.
