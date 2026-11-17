---
name: lint-toolkit
description: The optional mxcli lint and shortcut-command toolkit for a mendix-agentic workspace — model lint against the saved .mpr with the suite's Starlark rules, a diff of saved model changes, the catalog for bulk metadata queries, exploring the model, reading a snippet (the connection can't), checking for errors, and adding an entity or building create/read/update/delete around one. Use only in a workspace whose .claude/mendix-project.json has "lint": { "enabled": true }; elsewhere it is off and this skill does nothing. Needs the mxcli tool installed.
---

# Lint and shortcut-command toolkit (optional)

**Off unless the project turns it on.** Check `.claude/mendix-project.json` first: without
`"lint": { "enabled": true }`, stop and say the toolkit is off for this project. It needs the
`mxcli` command on the PATH; if `mxcli --version` fails, say so and stop.

Everything here except `create-crud`, `create-entity` and `validate-project` reads the `.mpr`
**on disk**, the last saved state. On a Studio Pro version where writes save themselves (11.12.6,
11.15) that is the live model; on one where they don't, or that isn't in
`studio-pro-authoring/reference/tested-limits.md` yet, save first yourself (never ask Josh):
`powershell -NoProfile -File "${CLAUDE_PLUGIN_ROOT}/skills/autonomous/scripts/save-app.ps1" -Mpr <checkout .mpr>`. For
live validation use the error check (`ped_check_errors`), never lint.

The app file is `node "${CLAUDE_PLUGIN_ROOT}/lib/settings.mjs" mprPath`, the project's modules
`identity.modules`, its naming prefixes in its own rules: never a name written into a command here.

**mxcli only reads.** The suite's command-write guard (`hooks/guard-exec.mjs`) refuses every mxcli
form that writes the model (`exec`, `rename`, `init`, `new`, `add-tool`, `test`, `widget init`,
`diag --fix`, `tui`, `docker`, the bare REPL, and `-c` with anything but a read such as `SHOW`, `DESCRIBE`, `SELECT`,
`SEARCH` or `REFRESH CATALOG`), and any shell write into the checkout, output redirections
included: save a lint run's output in the scratchpad, never beside the app. Model changes go
through the Studio Pro connection.

## The pieces

| Job | Read |
| --- | --- |
| Understand the model before changing it: live over the connection, or in bulk from disk | `reference/explore.md` |
| Read a snippet (the connection can't) | `reference/snippet.md` |
| Check the model for errors: the error check, and `mx check` as the disk-only fallback | `reference/validate-project.md` |
| Lint the model: built-in rules plus the suite's Starlark rules | `reference/lint.md` |
| See which model units changed since a git reference | `reference/diff-local.md` |
| Rebuild the catalog for bulk metadata queries, and when not to | `reference/refresh-catalog.md` |
| What mxcli misreads, and when its catalog needs a refresh | `reference/mxcli-limits.md` |
| Add an entity over the connection | `reference/create-entity.md` |
| Build create/read/update/delete around an entity (pages are a manual step) | `reference/create-crud.md` |
| Record a turned-off rule or an accepted finding, and check the record | `reference/lint-register.md` |

## The rules

The suite's Starlark rules are in this plugin's `lint/rules/` (`${CLAUDE_PLUGIN_ROOT}/lint/rules`).
`mxcli lint` loads rules only from `.claude/lint-rules/` **beside the app file** (in the checkout,
not the workspace), so a project that turns the toolkit on copies them there, kept out of the
app's history (`/.claude/` in the checkout's `.git/info/exclude` when the app's repo doesn't
track it). Rules left in the workspace's `.claude/lint-rules/` never load: the run sees only
Mendix's built-in rules, and `lint-register.mjs` says `MISPLACED`. A rule the project turns off keeps its file, renamed to `.star.off`. That folder is in the
checkout, so the shell may copy or rename rules there only when the project lists
`.claude/lint-rules` in `checkoutWrites.allowedPaths`; otherwise Josh does it.
The suite's copies are the source: a fix to a rule goes into the suite, not into one project's copy.
A house-style rule the codebase never followed (CONV010, `ACT_` holds only UI actions, is the usual
one) is turned off per project: its `.star.off` plus a register row.

## The register: every turned-off rule and accepted finding, with its reason

A project that lints keeps a register (`lint.register`, default `docs/lint-register.md`) of every
rule it turned off and every finding it accepted on purpose, each with its reason. Turning a rule
off and adding its row happen in the same change. After a lint run, save its output and check
both:

```
node "${CLAUDE_PLUGIN_ROOT}/skills/lint-toolkit/scripts/lint-register.mjs" --command
# it prints one line: a full-catalog build, then the lint. Run it as printed, adding the redirect:
mxcli search "anything" -q --format names -p "<app>.mpr"; mxcli lint -p "<app>.mpr" --exclude System > "<scratchpad>/lint.txt" 2>&1
node "${CLAUDE_PLUGIN_ROOT}/skills/lint-toolkit/scripts/lint-register.mjs" --output "<scratchpad>/lint.txt"
```

Every run leaves out the modules in `lint.exclude` (default `System`); the check doesn't count a
finding in one.

A `BLIND RUN` (the catalog was built in fast mode, so the security rules saw no access rules and
reported nothing), `NO MODE` (no catalog line saying full mode) or `NO RESULT` is never a clean lint: rebuild the catalog in full mode and run
it again (`reference/refresh-catalog.md`: the guard refuses `mxcli exec`, and that page says how to get a full catalog anyway).
Each `FINDING` is fixed, or accepted in the register with its reason, before the
commit. Shape and rules: `reference/lint-register.md`.

Not here yet: the install and upgrade of a project's rule copy by the suite.
