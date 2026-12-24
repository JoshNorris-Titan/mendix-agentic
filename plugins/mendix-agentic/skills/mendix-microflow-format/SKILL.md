---
name: mendix-microflow-format
description: Auto-layout / format a Mendix microflow's canvas — computes correct relativeMiddlePoint coordinates, box widths, lane placement, merge routing, and connector bow, so nobody hand-calculates positions after creating or restructuring a microflow via ped_create_document/ped_update_document over the Studio Pro MCP server. Use whenever a microflow was just created/edited via ped_* tools, or the user asks to "format", "clean up", "tidy", or "auto-layout" a microflow.
---

# Mendix Microflow Formatter

A deterministic, rule-based layout normalizer for a Mendix microflow's canvas. It implements
the same spacing/lane/merge/branch-layout conventions taught by the Studio-Pro-MCP
`microflow-common` skill's `layout/*.md` rules (edge gaps, happy-path-continues-straight,
alternative-exits-perpendicular, loop containers sized to their children, etc.) — but as code,
so a microflow built or edited through `ped_create_document`/`ped_update_document` gets a clean,
idempotent layout without anyone hand-computing coordinates activity by activity.

Originated in the Titan Time project; generalized here so any Mendix project's Claude Code
session can use it.

## When to use

**Not where the connection has the `lisp_run_script` tool (11.17.0 to 11.18.0).** There Studio Pro lays a new microflow out itself, its own microflow skill forbids
setting positions, and a changed flow is laid out with the flow's `layout` method (`studio-pro-authoring/reference/studio-pro-11.17.md`).
This skill is for every version whose connection has the `ped_*` tools (11.12.2 to 11.16.1).


- Right after creating a new microflow via `ped_create_document`, or after a structural edit
  (activities added, removed, or repositioned) via `ped_update_document`.
- Whenever the user asks to "format", "clean up", "tidy", or "auto-layout" a microflow.
- Before finishing a ticket that added/changed microflow logic, so the visual layout doesn't
  look hand-mangled when Josh reviews it in Studio Pro.

## What it does NOT do

It never touches the model directly. It reads (via `mcpread.py`), computes, and prints a list
of `ped_update_document` operations — applying them is always an explicit step you (the agent)
take, so the project's normal write path (pre-write checkpoint hook, `ped_check_errors`
afterward) stays intact.

## Invocation workflow

1. **Read the microflow's current structure.**
   ```
   python <skill-dir>/mcpread.py <Module.MicroflowName> > <scratchpad>/<name>.json
   ```
   Connects to the Studio Pro MCP HTTP endpoint on the port in the workspace's
   `.claude/mendix-project.json` (mendix-agentic workspaces). Elsewhere it falls back to 7782;
   set the override when a project's `.mcp.json` binds a different port:
   ```
   MENDIX_MCP_ENDPOINT=http://localhost:<port>/mcp python <skill-dir>/mcpread.py <Module.MicroflowName> > <scratchpad>/<name>.json
   ```
   The geometry rules were measured on Studio Pro 11.12.2. On a newer version, compare one
   formatted flow in Studio Pro before formatting many (11.15's microflow constructors changed
   shape; see the authoring skill's `reference/tested-limits.md`).
   Use the session's scratchpad directory for the intermediate file, never a project directory.

2. **Compute the operations.**
   ```
   python <skill-dir>/mfformat.py --emit-ops <scratchpad>/<name>.json
   ```
   Prints a JSON array of `{path, operation}` entries to stdout, and a one-line
   `-- N operations for <name> (K loop(s))` summary to stderr. Only genuine differences are
   emitted — a flow that's already well-formatted can legitimately emit zero operations; that's
   success, not a failure to find work.

3. **Apply the operations.** Pass the emitted JSON array directly as the `operations` argument
   to `mcp__mendix__ped_update_document` — the shape already matches
   (`documentType: "Microflows$Microflow"`, `documentName: "<Module.MicroflowName>"`). No
   transformation needed.

4. **Verify.** Run `mcp__mendix__ped_check_errors` on the document afterward, per the standard
   Error-Fixing Protocol: one fix attempt if errors appear, then stop and report if they persist.

## Files in this skill

- `mfformat.py` — the layout engine (`--selftest` to verify the rules against known geometry,
  `--dry-run FILE` to preview a computed layout without emitting operations, `--emit-ops FILE`
  for the real output). Holds no geometry constants itself — every number comes from
  `mflayout.toml`, which sits next to it. Tune spacing/sizing/padding there, not in the code.
- `mflayout.toml` — every layout rule and constant (edge gaps, node sizes, caption-width
  formula, parameter stacking, lane gaps, connector routing, loop padding, docstring shape),
  each documented inline with the observed real-model measurements it was derived from.
- `mcpread.py` — fetches a microflow's full node/flow structure over the Studio Pro MCP HTTP
  connection into the JSON shape `mfformat.py` expects (`{"name", "nodes", "flows"}`), including
  the nested reads needed for loop bodies, action captions, case values, and bezier control
  vectors.
- The global copy of this skill also has `sweep.py`, a batch reporter that lists microflows
  through mxcli. The starter does not use mxcli, so it is left out here; to scope a larger
  cleanup, list a module's microflows with `ped_list_folder` and dry-run each.
