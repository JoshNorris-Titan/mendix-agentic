---
id: SPB-185
title: "A kickoff script prepares a new app's workspace so an unattended run can start"
type: story
status: backlog
priority: P3
epic: SPB-097
estimate: M
assignee: josh
labels: [starter]
depends_on: []
requested_by: 
---

# SPB-185 — A kickoff script prepares a new app's workspace so an unattended run can start

## Context

Decided by SPB-115 (2026-11-05). An unattended (`claude -p`) kickoff of `new-mendix-project` stops at
its workspace step: `git init` (the suite's git guard asks first) and writing `.mcp.json`,
`.claude/mendix-project.json` and the template part of `.claude/settings.json` (Claude Code's
protected-config prompt), plus `scaffold-workspace` step 5's four plugin commands (item 3: marketplace add, install
the starter, install the suite, record the version). The decision: a kickoff script, run by Josh or
by the launcher before the session starts, does these things outside Claude, so the session that
follows needs no loosening of the guard or of the protected-file prompts.

**Trigger:** build it the first time Josh wants a new app made with nobody at the keyboard. Until
then the kickoff stays interactive.

## Acceptance criteria

- [ ] The starter has a kickoff script that, given the app name, workspace folder, Studio Pro version and MCP port, runs `git init -b main`, writes `.gitignore`, `.gitattributes`, `CLAUDE.md`, the two generated private values (step 4), `.mcp.json`, `.claude/mendix-project.json` and the template `.claude/settings.json`, adds the marketplace, installs the starter and the suite at project scope and records the version, the same as `scaffold-workspace` steps 3 to 5 would; creating the GitHub repo and `origin` (step 5.4) stays in the session
- [ ] It refuses a folder that already holds a workspace or a git repository, and prints what it wrote
- [ ] `new-mendix-project` detects a workspace the script made and starts at the next step without asking again
- [ ] Proven: script, then an unattended `claude -p` kickoff gets past step 1 with no prompt, in a throwaway folder; the run's ledger is the evidence
- [ ] Shipped as a starter release with a `CHANGELOG.md` entry

## Notes

Options weighed in SPB-115's Notes.
