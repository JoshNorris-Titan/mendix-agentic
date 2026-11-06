# AGENTS.md

The operating manual for this project lives in **[CLAUDE.md](./CLAUDE.md)** — read it.

This file is intentionally a thin pointer so the same content isn't loaded twice. Reference
material lives in `.ai-context/skills/` (read the one skill that matches your task — see the
*Skills* section in CLAUDE.md), not in always-on context.

**In one line:** the model is authored through the **Studio Pro MCP server**
(`mcp__mendix__ped_*`, Studio Pro must be open) — start with
[.ai-context/skills/studio-pro-mcp.md](.ai-context/skills/studio-pro-mcp.md). `mxcli` is a
read-only fallback whose writes are blocked; Docker is retired; you never save, run, or commit —
and DataConnect is a **shared module**, so name the blast radius before you change a published
surface.
