---
id: SPB-115
title: "new-mendix-project can't finish its workspace step unattended"
type: spike
status: done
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

- [x] The ways to let an unattended kickoff do these four things are listed (a kickoff script that writes them, settings it passes, or the guard's own allowance), with what each opens up
- [x] Josh has picked one, or chosen to keep the kickoff interactive

## Notes

Ledger of the proof: `C:\Users\Josh\Mendix\spb-agentic-proof\work\setup.md`, step 1.

From SPB-101 (2026-11-03): `scaffold-workspace` step 3 now runs four commands (marketplace add from GitHub, install the starter, install the suite, record the version), so there's one more command to allow for an unattended run.

**Options (2026-11-05).**

1. **A kickoff script** (starter), run by Josh or the launcher before the session: `git init`, `.gitignore`, `.mcp.json`, `.claude/mendix-project.json`, the template `.claude/settings.json`, and step 3's marketplace add, two installs and version record. Opens up: nothing for the agent; the script runs as Josh, outside Claude, and the guard and protected-file prompts stay as they are.
2. **Settings the unattended run passes** (`--allowedTools` / an allow list for `Bash(git init)` and `Write` on the three config files, or `--permission-mode bypassPermissions`). Opens up: the narrow form still lets an agent rewrite its own `.claude/settings.json` in that session, which is how it could widen its own permissions; the broad form turns every prompt off for the whole run.
3. **The guard's own allowance** (guard-git lets `git init` through in an empty folder that is not yet a repo). Opens up: little, but it only covers one of the four; the config-file prompts are Claude Code's, not the suite's, and the guard can't waive them.
4. **Keep the kickoff interactive.** Opens up nothing; a new app always needs Josh for step 1.

**Decision (recommended, pre-approved by Josh for this pass): option 1, a kickoff script.** It is the only option that covers all the stops without letting an agent edit its own settings or weakening the guard, and it is reusable by a person running the kickoff by hand. Until its trigger (the first time Josh wants a new app made with nobody at the keyboard), the kickoff stays interactive. Implementation: SPB-185 (backlog, carries the trigger).

Approval (2026-11-05): Josh, in the orchestrating session, pre-approved the recommended answer on every open decision in this backlog pass and asked that tickets close without a final approval stop.
