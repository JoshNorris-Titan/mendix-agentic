---
name: lint-toolkit
description: The optional mxcli lint and shortcut-command toolkit for a mendix-agentic workspace — model lint against the saved .mpr with the suite's Starlark rules, a diff of saved model changes, the catalog for bulk metadata queries, and building create/read/update/delete around an entity. Use only in a workspace whose .claude/mendix-project.json has "lint": { "enabled": true }; elsewhere it is off and this skill does nothing. Needs the mxcli tool installed.
---

# Lint and shortcut-command toolkit (optional)

**Off unless the project turns it on.** Check `.claude/mendix-project.json` first: without
`"lint": { "enabled": true }`, stop and say the toolkit is off for this project. It needs the
`mxcli` command on the PATH; if `mxcli --version` fails, say so and stop.

Everything here except `create-crud` reads the `.mpr` **on disk**, the last saved state. On a Studio
Pro version where writes save themselves (11.12.6, 11.15) that is the live model; on one where they
don't (11.12.2), say which state the result describes. For live validation use the error check
(`ped_check_errors`), never lint.

## The pieces

| Job | Read |
| --- | --- |
| Lint the model: built-in rules plus the suite's Starlark rules | `reference/lint.md` |
| See which model units changed since a git reference | `reference/diff-local.md` |
| Rebuild the catalog for bulk metadata queries | `reference/refresh-catalog.md` |
| Build create/read/update/delete around an entity (pages are a manual step) | `reference/create-crud.md` |
| Record a turned-off rule or an accepted finding, and check the record | `reference/lint-register.md` |

## The rules

The suite's Starlark rules are in this plugin's `lint/rules/` (`${CLAUDE_PLUGIN_ROOT}/lint/rules`).
`mxcli lint` loads rules from the project's `.claude/lint-rules/`, so a project that turns the
toolkit on copies them there. A rule the project turns off keeps its file, renamed to `.star.off`.
The suite's copies are the source: a fix to a rule goes into the suite, not into one project's copy.

## The register: every turned-off rule and accepted finding, with its reason

A project that lints keeps a register (`lint.register`, default `docs/lint-register.md`) of every
rule it turned off and every finding it accepted on purpose, each with its reason. Turning a rule
off and adding its row happen in the same change. After a lint run, save its output and check
both:

```
mxcli lint -p <app>.mpr > "<scratchpad>/lint.txt" 2>&1
node "${CLAUDE_PLUGIN_ROOT}/skills/lint-toolkit/scripts/lint-register.mjs" --output "<scratchpad>/lint.txt"
```

A `BLIND RUN` (the catalog was built in fast mode, so the security rules saw no access rules and
reported nothing), `NO MODE` (no catalog line saying full mode) or `NO RESULT` is never a clean lint: rebuild the catalog in full mode and run
it again. Each `FINDING` is fixed, or accepted in the register with its reason, before the
commit. Shape and rules: `reference/lint-register.md`.

Not here yet (studio-pro-box SPB-112): the `explore`, `snippet`, `validate-project` and
`create-entity` commands, the rules README and `conv010`, which differ between Titan Time and
WebCoQuote and are merged there; and the install and upgrade of a project's rule copy, which
follows the mirror's managed copy (SPB-110).
