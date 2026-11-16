# Read a Snippet

> **Reads the `.mpr` on disk — the last save.** If a snippet was edited through MCP this session
> and not saved, this shows the *previous* version. Say which it is when you report. Live truth for
> a snippet is `mcp__mendix__ped_read_document` with documentType `Pages$Snippet`; this command is
> the fallback for when that isn't available (it errors, or Studio Pro is closed).

Read a snippet's structure. `pg_read_page` takes a **page** name only, so snippets have no direct
MCP page-tool equivalent — mxcli covers the gap.

**Argument:** a qualified snippet name, e.g. `PurchaseApprovals.SNIP_Example`. With no argument, list them.

## Commands

```bash
MPR="Purchasing.mpr"

# No argument: what snippets exist (folder + parameter count)
mxcli -p "$MPR" show snippets PurchaseApprovals

# The main one: full widget tree in readable MDL
mxcli -p "$MPR" describe snippet PurchaseApprovals.SNIP_Example

# Definition + which pages use it
mxcli -p "$MPR" context PurchaseApprovals.SNIP_Example

# Machine-readable, easier to assert against
mxcli -p "$MPR" --json describe snippet PurchaseApprovals.SNIP_Example
```

## What `describe snippet` gives you

The header carries the parameter and folder:

```
create or modify snippet PurchaseApprovals.SNIP_Example
  (Params: { $Example: PurchaseApprovals.SomeEntity }, Folder: 'SomeFolder')
```

...then the nested widget tree — layout grids, containers, galleries with their datasource
microflows, comboboxes, `ContentParams`, `DesignProperties`, and **explicit widget names**.
Those names are the `.mx-name-*` selectors Playwright tests need, so this is the right source
when writing or fixing a test against a snippet.

## Rules

- **Delegate the dump.** A large snippet runs to hundreds of lines. Send `describe` to a subagent
  and keep the answer, not the tree — unless Josh asked to see the structure.
- **Don't trust a negative usage result.** `context`'s "Used By Pages" and `mxcli search` come from
  a cached catalog that is built without source indexing by default, and will report *nothing* for
  a snippet that is genuinely in use. Run `REFRESH CATALOG SOURCE` (`/refresh-catalog`) before
  reporting "no page uses this".
- **`mxcli refs` exits 255 when it finds nothing.** That is an empty result, not a failure.
- **To change a snippet, stop here.** Edits go through MCP (`pg_patch_page` /
  `ped_update_document` → `ped_check_errors`). Every mxcli write form is hook-blocked.

Deeper reference: `.ai-context/skills/mxcli-fallback.md`.
