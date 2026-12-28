# Read a snippet

> **Reads the `.mpr` on disk: the last save.** On a Studio Pro version whose writes don't save
> themselves, unsaved changes are not in it: save first yourself (never ask Josh) with
> `powershell -NoProfile -File "${CLAUDE_PLUGIN_ROOT}/skills/autonomous/scripts/save-app.ps1" -Mpr <checkout .mpr>`.
>
> **Up to 11.16 this is the only read path there is.** The connection can't read a snippet:
> `ped_find_document` and `ped_read_document` reject `Pages$Snippet`, `ped_check_errors` answers
> `No API registered for unit type 'Pages$Snippet'` (`studio-pro-authoring/reference/tested-limits.md`),
> and `pg_read_page` / `pg_patch_page` take a **page** name only. Up to 11.15 `Pages$Layout` is rejected the
> same way (11.16.0 and 11.16.1 read a layout). There is no live read to fall back to there: mxcli is it.
> From 11.17 a script reads snippets and layouts live (`studio-pro-authoring/reference/studio-pro-11.17.md`).

**Argument:** a qualified snippet name, `<Module>.<Snippet>`. With none, list them.

## Commands

The app file is `node "${CLAUDE_PLUGIN_ROOT}/lib/settings.mjs" mprPath`; quote it.

```bash
# What snippets a module has (folder and parameter count)
mxcli -p "<app>.mpr" show snippets <Module>

# The full widget tree in readable MDL
mxcli -p "<app>.mpr" describe snippet <Module>.<Snippet>

# The definition and which pages use it
mxcli -p "<app>.mpr" context <Module>.<Snippet>

# Machine-readable, easier to assert against
mxcli -p "<app>.mpr" --json describe snippet <Module>.<Snippet>
```

## What `describe snippet` gives

A header with the parameters and folder:

```
create or modify snippet <Module>.<Snippet>
  (Params: { ... }, Folder: '...')
```

then the nested widget tree: layout grids, containers, galleries with their data-source
microflows, combo boxes, `ContentParams`, `DesignProperties`, and **explicit widget names**. Those
names are the `.mx-name-*` selectors a browser test needs, so this is the source when writing or
fixing a test against a snippet.

## Rules

- **Hand the dump to a subagent.** A large snippet runs to hundreds of lines; keep the answer, not
  the tree, unless Josh asked to see the structure.
- **Don't trust a negative usage result.** `context`'s "Used By Pages" and `mxcli search` come from
  a cached catalog built without source indexing, and report *nothing* for a snippet that is in
  use. Rebuild with source indexing (`refresh-catalog.md`) before reporting "no page uses this".
  `mxcli refs` has been seen reporting no references for a snippet that plainly had one:
  corroborate by searching `mprcontents/` for the qualified name.
- **`mxcli refs` exits 255 when it finds nothing.** That is an empty result, not a failure.
- **Changing a snippet is not a connection job.** There is no write path: the connection rejects
  the type, and mxcli writes are refused. It is hand work in Studio Pro (or Maia there). If a
  project's snippet needs frequent edits, folding it into its callers is the project's call.
  **Never fold a Marketplace or Mendix snippet**: they are readable, but folding one breaks the
  module's next upgrade.
