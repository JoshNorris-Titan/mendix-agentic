# Validate the project

Check the model for consistency errors (CE codes), warnings (CW codes) and other issues.

## Use `ped_check_errors`, not `mx check`

Where the connection has `lisp_run_script` (11.17.0 to 11.18.0) the same check is the script command `(check-errors :type <Type> :document <Module.Name>)`
through `lisp_run_script` (`studio-pro-authoring/reference/studio-pro-11.17.md`); everything below holds for it too.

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
  error left in the model blocks the commit.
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

`mx` is `C:/Program Files/Mendix/<studioProVersion>/modeler/mx.exe`, or the one the `MENDIX_MX`
environment variable names when it is set (a full path, or a bare name on PATH), as the suite's
own scripts use (`lib/mx-path.mjs`). The app file is
`node "${CLAUDE_PLUGIN_ROOT}/lib/settings.mjs" mprPath`. If that `mx` is missing,
`mxcli setup mxbuild -p "<app>.mpr"` fetches one. Say which state it validated when you report.

`studio-pro-authoring/scripts/mx-check.mjs` does all of that in one command (the project's `mx`, its
`.mpr`, a wait for the file to settle, a refusal while a write that doesn't save itself isn't saved yet) and is the
whole-app check where `ped_check_errors` takes `documents`, which has no whole-app form
(`studio-pro-authoring/reference/expressions-and-errors.md`).

## Related

- `lint.md`: convention and security rules, also read from disk.
