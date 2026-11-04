# Validate Project

Check the model for consistency errors (CE codes), warnings (CW codes) and other issues.

## Use `ped_check_errors` — not `mx check`

On this project Studio Pro holds the live model and your changes are **unsaved**. `mx check`
reads the `.mpr` on disk, so it validates the *last saved* state and will happily report a clean
model while your edit sits broken in memory.

```
mcp__mendix__ped_check_errors
```

Run it after **every** write (`ped_create_document`, `ped_update_document`, `pg_patch_page`),
not only at the end of a ticket. It is the same consistency check Studio Pro's Errors pane runs.

## Reading the result

- **Errors (CE####)** — must be zero before handoff. Fix them in the same session; a consistency
  error left in Studio Pro's memory blocks Josh's save-and-commit.
- **Warnings (CW####)** — judge them. Pre-existing warnings in untouched documents are not
  yours to fix; new ones on documents you touched are.
- Always report the actual output as evidence rather than asserting "validation passed".

## Fallback: `mx check` (stale, disk-only)

Only meaningful **after** Josh has saved, and only to confirm the saved-to-disk state — e.g.
before a commit.

```bash
mx check "C:/Users/Josh/Mendix/WebCoQuote/Sales-main/Sales.mpr"
```

If `mx` is missing: `mxcli setup mxbuild -p "C:/Users/Josh/Mendix/WebCoQuote/Sales-main/Sales.mpr"`. Note this validates a file that
may lag the model you just edited; say so when you report it.

## Related

- `/lint` — convention and security rules (Starlark, also disk-based → save first)
- `.ai-context/skills/studio-pro-mcp.md` — the write cycle this gates
