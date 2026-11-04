# Read a Snippet

> **Reads the `.mpr` on disk — the last save.** If Studio Pro has unsaved changes, this shows the
> *previous* version. Say which it is when you report.
>
> **This is the only read path there is.** MCP cannot read a snippet at all: `ped_find_document`
> and `ped_read_document` reject `Pages$Snippet`, and `pg_read_page` / `pg_patch_page` take a
> **page** name only. `Pages$Layout` is rejected the same way. So there is no live-truth
> alternative to fall back to — mxcli is it.

Read a snippet's structure.

**Argument:** a qualified snippet name, e.g. `<Module>.Snip_Something`. With no argument, list them.

## Commands

```bash
MPR="C:/Users/Josh/Mendix/WebCoQuote/Sales-main/Sales.mpr"

# What snippets exist in a module (folder + parameter count)
mxcli -p "$MPR" show snippets <Module>

# Full widget tree in readable MDL
mxcli -p "$MPR" describe snippet <Module>.Snip_Something

# Definition + which pages use it
mxcli -p "$MPR" context <Module>.Snip_Something

# Machine-readable, easier to assert against
mxcli -p "$MPR" --json describe snippet <Module>.Snip_Something
```

## Rules

- **Delegate the dump.** A large snippet runs to hundreds of lines. Send `describe` to a subagent
  and keep the answer, not the tree — unless Josh asked to see the structure.
- **Don't trust a negative usage result.** `context`'s "Used By Pages" and `mxcli search` come from
  a cached catalog that is built without source indexing by default, and will report *nothing* for
  a snippet that is genuinely in use. Run `REFRESH CATALOG SOURCE` (`/refresh-catalog`) before
  reporting "no page uses this". Corroborate `mxcli refs` by scanning `mprcontents` for the
  qualified name.
- **`mxcli refs` exits 255 when it finds nothing.** That is an empty result, not a failure.
- **To change a snippet, stop here — and it is not an MCP job.** There is no write path: every
  mxcli write form is hook-blocked, and MCP rejects the document type. Editing a snippet is hand
  work in Studio Pro.

Deeper reference: `.ai-context/skills/mxcli-fallback.md`.
