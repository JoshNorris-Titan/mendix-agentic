---
id: SPB-114
title: "Studio Pro 11.12.6's connection stops answering after three module creations"
type: bug
status: in-progress
priority: P2
epic: SPB-097
estimate: M
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-114 — Studio Pro 11.12.6's connection stops answering after three module creations

## Context

Seen again in SPB-100's new-app proof (2026-11-03): on a fresh 11.12.6 app (`spb-agentic-proof`, MCP port
7799) the setup created three modules with `ped_create_module` (Main, Core, SPBAgenticProof_Theme), and from the
next call on every connection call timed out; a direct `mcp-ping.mjs 7799` timed out too, and `close-app.ps1`
couldn't read the window (UI Automation `FindAll` timed out), so Studio Pro itself was hung. The same thing was
filed as SPB-077 in the old plan (three `ped_create_module` calls on 11.12.6), deleted with that plan on
2026-11-03. Any new app on 11.12.6 hits it at the model-structure step, so the starter's setup can't get past
step 3 there without a restart.

## Acceptance criteria

- [ ] What triggers it is pinned down on the throwaway app (three module creations in a row, or something else), with the log lines
- [ ] The suite avoids it on 11.12.6 (for example, a restart of Studio Pro between module creations, or another route), written in `tested-limits.md` and the model-structure step
- [ ] A fresh 11.12.6 app gets through the model-structure step without a hang

## Notes

The hung Studio Pro was left running for Josh to close (PID 30676 on 2026-11-03). Ledger:
`C:\Users\Josh\Mendix\spb-agentic-proof\work\setup.md`, "Step 3".
