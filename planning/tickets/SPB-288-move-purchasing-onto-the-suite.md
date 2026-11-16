---
id: SPB-288
title: Move Purchasing onto the suite
type: story
status: in-progress
priority: P1
epic: SPB-097
estimate: L
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-288 — Move Purchasing onto the suite

## Context

Josh asked (2026-11-15) to put the suite on Purchasing, C:\Users\Josh\Mendix\Purchasing-main (Studio Pro 11.12.2, MCP port 7783, branch main, clean, up to date with origin), in a workspace folder C:\Users\Josh\Mendix\Purchasing. Like DataConnect before SPB-238, it runs its own gitignored local tooling: a 192-line CLAUDE.md, AGENTS.md, .claude hooks (guard-exec, pre-write-checkpoint, post-write-remind), 11 mxcli commands, 29 lint rules, .ai-context, mxcli, plans. Purchasing embeds the DataConnect shared module. Follows the SPB-238 recipe.

## Acceptance criteria

- [ ] The move is done on a proof copy first (`C:\Users\Josh\Mendix\spb-288-proof\purchasing`), with `workspace-doctor.mjs` run there, and Josh approves a proof page before the real folder changes
- [ ] Purchasing has a workspace folder `C:\Users\Josh\Mendix\Purchasing` with the checkout moved inside it as `main`; the checkout's git state (branch, HEAD `7a9befd5`, clean tree) is unchanged by the move
- [ ] The workspace declares the suite from GitHub at `ref: "release"` with `autoUpdate: false`, enables only `mendix-agentic@mendix-agentic`, has it installed at project scope, and records the version with `upgrade-suite`
- [ ] `mendix-project.json` carries `checkout: "main"`, `studioProVersion: "11.12.2"`, the MCP port chosen at Gate 1, `identity.modules`, the lint and test settings chosen at Gate 1; `settings.mjs problems` is empty
- [ ] Purchasing's own rules (from its current CLAUDE.md and AGENTS.md) are in the workspace `CLAUDE.md`; what duplicates the suite core is cut, shown on the proof first
- [ ] Its own hooks and slash commands are retired (the suite covers them); of `.ai-context` only what Gate 1 keeps stays
- [ ] No file in the workspace is a private copy of a suite file (listed and checked against the suite)
- [ ] `workspace-doctor.mjs` passes in the real workspace, a session started there loads the suite and reads Purchasing's rules, and the external backup `C:\Users\Josh\purchasing-agentic-config` matches the new layout

## Notes

2026-11-15: found while reading: `.mcp.json` points at 7783 (no other project uses it; Titan Time 7782, Demo App 7785, WebCoQuote 7787, DataConnect 7788); 56 entries in `.ai-context/skills`; `C:\Users\Josh\purchasing-agentic-config` exists; `Purchasing-ATTACHMENTS-REFERENCE` sits beside the checkout and is not part of this move. Studio Pro is not running.

2026-11-15: Gate 1 at `reviews/spb-288-gate-1.html`, waiting on approval.
