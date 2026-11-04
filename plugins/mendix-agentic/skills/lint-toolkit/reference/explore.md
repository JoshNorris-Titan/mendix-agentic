# Explore the project

Understand the model before changing it. Two channels: pick by whether you need *live* truth or
*breadth*.

## Live (the connection): what Studio Pro holds right now

Use this whenever the answer will drive a write, or when anything has been edited this session.

```
mcp__mendix__list_modules                    # start here; also confirms you're on the right app
mcp__mendix__ped_list_folder                 # walk a module's documents
mcp__mendix__ped_find_document               # locate a microflow / entity / page by name
mcp__mendix__ped_read_document               # read its actual shape
mcp__mendix__pg_read_page                    # page structure and widgets
mcp__mendix__search_mendix_knowledge_base    # Mendix's own reference (a handler on 11.15)
```

## Bulk (mxcli, read-only): breadth over the saved model

Faster for sweeps across the whole app, but it reads the **`.mpr` on disk**: the last saved state
(see `SKILL.md` for which Studio Pro versions save a write by themselves). Fine for orientation;
never cite it as proof of the current state. The app file is
`node "${CLAUDE_PLUGIN_ROOT}/lib/settings.mjs" mprPath`; quote it, the path may have a space.

```bash
mxcli -p "<app>.mpr" -c "SHOW MODULES"
mxcli -p "<app>.mpr" -c "DESCRIBE MICROFLOW <Module>.ACT_Something"
mxcli -p "<app>.mpr" -c "SHOW CONTEXT OF <Module>.ACT_Something"
mxcli -p "<app>.mpr" -c "SHOW IMPACT OF <Module>.SomeEntity"
mxcli search "pattern"
```

`DESCRIBE` is the cheap read: `describe entity <Module>.Foo` answers an attribute's type in a few
lines where a whole domain-model read over the connection returns every entity in the module. But
it misreads some things (`mxcli-limits.md`): the body you reason about comes from the connection.

## Rules

- **Hand large dumps to a subagent** so the raw output doesn't fill this context; keep the
  conclusion, not the listing.
- Say which channel each finding came from. "Live" and "as of the last save" are different claims.
- Read at most **one** skill before acting.

## Project shape

The project's own modules are `identity.modules` in `.claude/mendix-project.json`, and its naming
prefixes are in its rules (`workflow.rules`). Anything else `list_modules` shows is Marketplace or
Mendix's own and rarely the right place to change anything.
