# Explore Project

Understand the model before changing it. Two channels — pick by whether you need *live* truth or
*breadth*.

## Live (MCP) — what Studio Pro actually holds right now

Use this whenever the answer will drive a write, or when anything has been edited this session.

```
mcp__mendix__list_modules                    # start here; also confirms you're on the right app
mcp__mendix__ped_list_folder                 # walk a module's documents
mcp__mendix__ped_find_document                # locate a microflow / entity / page by name
mcp__mendix__ped_read_document                # read its actual shape
mcp__mendix__pg_read_page                    # page structure + widgets
mcp__mendix__search_mendix_knowledge_base    # Mendix-official reference
```

## Bulk (mxcli, read-only) — breadth over a saved model

Faster for sweeps across ~289 microflows and 28 entities, but it reads the **`.mpr` on disk**,
which reflects the **last save**. Fine for orientation; never cite it as proof of current state.

```bash
mxcli -p "Purchasing.mpr" -c "SHOW MODULES"
mxcli -p "Purchasing.mpr" -c "DESCRIBE MICROFLOW PurchaseApprovals.ACT_Something"
mxcli -p "Purchasing.mpr" -c "SHOW CONTEXT OF PurchaseApprovals.ACT_Something"
mxcli -p "Purchasing.mpr" -c "SHOW IMPACT OF PurchaseApprovals.SomeEntity"
mxcli search "pattern"
```

## Rules

- **Delegate large dumps to a subagent** so raw output doesn't fill this context; keep the
  conclusion, not the listing.
- Say which channel each finding came from. "Live" and "as of last save" are different claims.
- Read at most **one** skill before acting.

## Project shape (for orientation)

**PurchaseApprovals** — the app (~289 microflows; naming `ACT_`/`DS_`/`SUB_`/`VAL_`; 28 entities;
99 pages; 2 workflows). **DataConnect** — embedded data-integration module (consumed OData).
**SAPODataConnector** — purchase-order sync to SAP. Everything else is standard Mendix
marketplace/system and rarely the right place to change anything.
