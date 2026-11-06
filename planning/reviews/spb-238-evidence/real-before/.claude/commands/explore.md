# Explore Project

Understand the model before changing it. Two channels — pick by whether you need *live* truth or
*breadth*.

## Live (MCP) — what Studio Pro actually holds right now

Use this whenever the answer will drive a write, or when anything has been edited this session.

```
mcp__mendix__list_modules                    # start here; also confirms you're on the right app
mcp__mendix__ped_list_folder                 # walk a module's documents
mcp__mendix__ped_find_document               # locate a microflow / entity / page by name
mcp__mendix__ped_read_document               # read its actual shape
mcp__mendix__pg_read_page                    # page structure + widgets
mcp__mendix__search_mendix_knowledge_base    # Mendix-official reference
```

`list_modules` must show `DataConnect`, `DataConnect_UI` and the `ZMX_*_SRV` modules. If it shows
`Main` / `Core` / `Titan_Theme`, you are pointed at Titan Time — stop.

## Bulk (mxcli, read-only) — breadth over a saved model

Faster for sweeps across 436 microflows / 167 pages / 46 entities, but it reads the **`.mpr` on
disk**, which reflects the **last save**. Fine for orientation; never cite it as proof of current
state.

```bash
export MPR="DataConnect.mpr"
mxcli -p "$MPR" -c "SHOW MODULES"
mxcli -p "$MPR" -c "DESCRIBE MICROFLOW DataConnect.SUB_Something"
mxcli -p "$MPR" -c "SHOW CONTEXT OF DataConnect.SUB_Something"
mxcli -p "$MPR" -c "SHOW IMPACT OF DataConnect.SomeEntity"
mxcli search "pattern"
```

Quote `-p` and every MDL identifier.

## Rules

- **Delegate large dumps to a subagent** so raw output doesn't fill this context; keep the
  conclusion, not the listing.
- Say which channel each finding came from. "Live" and "as of last save" are different claims.
- Read at most **one** skill before acting.
- **`SHOW IMPACT OF` is the one to run before changing a shared surface** — and remember it only
  sees *this* app. Consumers of the DataConnect module live in other repos.

## Project shape (for orientation)

**DataConnect** — the integration core (46 entities, 436 microflows, 167 pages, 40 constants,
1 published OData service; microflows `SUB_` / `ACT_`). **DataConnect_UI** — 1-page UI shell.
**ZMX_*_SRV** — consumed SAP OData service definitions, regenerated from SAP metadata (don't
hand-edit). **SAPODataConnector** — marketplace connector. Everything else is standard Mendix
marketplace/system and rarely the right place to change anything.
