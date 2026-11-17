# Validate the project

Check the model for consistency errors (CE codes), warnings (CW codes) and other issues.

## Use `ped_check_errors`, not `mx check`

`ped_check_errors` checks the model Studio Pro holds, the same check as its Errors pane. `mx check`
reads the `.mpr` on disk. Whether those are the same model depends on `studioProVersion`: some
versions save a write by themselves and some keep it in memory until Studio Pro saves (the suite saves with `skills/autonomous/scripts/save-app.ps1`; never ask Josh) (the "Does a
write save itself?" rows in `studio-pro-authoring/reference/tested-limits.md`). On a version that
doesn't save, or one not yet tested, `mx check` validates the *last saved* state and will report a
clean model while an edit sits broken in memory.

```
mcp__mendix__ped_check_errors
```

Run it after **every** write (`ped_create_document`, `ped_update_document`, `pg_patch_page`), not
only at the end. Its argument shape differs by version (tested limits).

## Reading the result

- **Errors (CE####)** must be zero before handoff. Fix them in the same session; a consistency
  error left in the model blocks Josh's commit.
- **Warnings (CW####)**: judge them. Ones already there in untouched documents are not yours; new
  ones on documents you touched are.
- Report the actual output as evidence, never "validation passed".
- An unchanged check ID after a write is no verdict (tested limits): wait and check again.
- Snippets and layouts can't be checked this way (`No API registered for unit type ...`).

## Fallback: `mx check` (disk only)

Only meaningful once the write is on disk, and only to confirm the saved state, for example
before a commit.

```bash
mx check "<app>.mpr"
```

`mx` is `C:/Program Files/Mendix/<studioProVersion>/modeler/mx.exe`. The app file is
`node "${CLAUDE_PLUGIN_ROOT}/lib/settings.mjs" mprPath`. If that `mx` is missing,
`mxcli setup mxbuild -p "<app>.mpr"` fetches one. Say which state it validated when you report.

## Related

- `lint.md`: convention and security rules, also read from disk.
