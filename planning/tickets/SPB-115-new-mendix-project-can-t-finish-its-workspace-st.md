---
id: SPB-115
title: "new-mendix-project can't finish its workspace step unattended"
type: spike
status: in-progress
priority: P3
epic: SPB-097
estimate: S
assignee: josh
labels: []
depends_on: []
requested_by: 
---

# SPB-115 — new-mendix-project can't finish its workspace step unattended

## Context

Found in SPB-100's new-app proof (2026-11-03). Run as an unattended `claude -p` session, the starter's workspace
step couldn't do four things: `git init` in the workspace (the suite's git guard asks first) and writing
`.mcp.json`, `.claude/mendix-project.json` and the template part of `.claude/settings.json` (protected config
files need a prompt). In a normal kickoff Josh is there to answer them, so the starter works as designed; but a
fully hands-off new app (the project's autonomy goal) can't get past step 1. **Trigger:** the first time Josh wants
a new app made with nobody at the keyboard.

## Acceptance criteria

- [ ] The ways to let an unattended kickoff do these four things are listed (a kickoff script that writes them, settings it passes, or the guard's own allowance), with what each opens up
- [ ] Josh has picked one, or chosen to keep the kickoff interactive

## Notes

Ledger of the proof: `C:\Users\Josh\Mendix\spb-agentic-proof\work\setup.md`, step 1.

From SPB-101 (2026-11-03): `scaffold-workspace` step 3 now runs four commands (marketplace add from GitHub, install the starter, install the suite, record the version), so there's one more command to allow for an unattended run.
