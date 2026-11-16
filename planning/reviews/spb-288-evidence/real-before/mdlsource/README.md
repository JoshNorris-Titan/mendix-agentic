# mdlsource/ — reviewable MDL change scripts

Every model change made through `mxcli` should be authored here first as an `.mdl`
script, then validated and executed. These files are the **human-readable record** of
what each change does — the review artifact that sits alongside the opaque `.mpr`.

## Convention

- One script per ticket / unit of work: `PUR-<ticket>-<short-desc>.mdl`
  (e.g. `PUR-101-approval-limit-attr.mdl`).
- Quote every identifier with double quotes (see the project `CLAUDE.md`).
- The VS Code MDL extension highlights these files.

## Lifecycle

```bash
mxcli check mdlsource/PUR-123-thing.mdl -p "Purchasing.mpr" --references   # validate (fast)
mxcli diff  -p "Purchasing.mpr" mdlsource/PUR-123-thing.mdl                 # preview, read it
mxcli exec  mdlsource/PUR-123-thing.mdl -p "Purchasing.mpr"                 # apply (feature branch only)
```

The `guard-exec` hook blocks `mxcli exec` on `main`; `pre-exec-checkpoint` snapshots the
`.mpr` to `.bak` before each exec; the full `mx check` is a pre-commit milestone (set
`TT_FULL_CHECK=1`), not a per-exec step.

## Note on version control

This directory is **gitignored** (the agentic tooling is kept out of the shared Mendix
Teamserver repo). It is captured by the external backup at
`C:\Users\Josh\purchasing-agentic-config`. If you want the MDL scripts to travel with the
`.mpr` into Teamserver history for review, remove `/mdlsource/` from `.gitignore`.
