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

- **Errors (CE)** — must be zero before you hand off. An unresolved CE means the app won't
  deploy, which lands on Josh at F5 or on Mendix Cloud.
- **Warnings (CW)** — judge them. A warning you *introduced* gets fixed or explained; a
  pre-existing one in a marketplace module is not your ticket.
- **Errors in a module you didn't touch** — say so rather than fixing silently. On a shared
  module, an unrelated "cleanup" is how an unreviewed change reaches Purchasing.

## If you need the disk-level check anyway

`mx check` still exists and validates the last saved state — useful only to confirm what Josh
has actually saved, never to validate your own unsaved edit. Say which one you ran.
