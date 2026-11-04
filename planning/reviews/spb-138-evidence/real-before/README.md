# WebCoQuote workspace

The agentic setup for the **Sales** Mendix app (the workspace keeps its old WebCoQuote name), copied from the Titan Time workspace
(`..\Titan Time`) **with** its UI mirror (`ui\`, scaffolded 2026-10-09, not yet proven) but without its e2e suite. Open Claude Code in this folder.

## Layout

```
WebCoQuote\
  CLAUDE.md          router + operating manual (gates, rules, Jira, quiet mode)
  instances.json     source of truth: checkout path + MCP port (7787)
  .mcp.json          atlassian (Jira) + mendix (localhost:7787) MCP servers
  wq-instance.ps1    list | doctor | launch -- reads instances.json, writes nothing
  .claude\           settings, hooks, agents, commands, skills, lint-rules
  .ai-context\       Mendix reference skills, read on demand
  docs\              facts the model cannot hold (empty for now)
  ui\                the React UI mirror (own git repo, no remote); see ui\CLAUDE.md
  Sales-main\        the Sales model checkout (its own git repo); never written by this setup
```

The model repo is nested inside this workspace, `C:\Users\Josh\Mendix\WebCoQuote\Sales-main\` (path in `instances.json`).
It is **never written to by this setup**.

**The model project is never touched.** Unlike Titan Time, nothing is synced into the checkout:
no `CLAUDE.md`, no `.claude`, no instance-marker file, no `.gitignore` edits. Everything lives
here, so a session must be opened at this folder. `.\wq-instance.ps1 doctor` warns if any agent
config ever shows up inside `Sales-main`.

## Running a session

1. `/webcoquote` (or `.\wq-instance.ps1 launch -Id main`) opens `Sales.mpr` in Studio Pro 11.12.2.
2. In Studio Pro: **Preferences → AI → MCP Server**, enable it on port **7787**.
3. In Claude Code, `/mcp` to reconnect `mendix`; authenticate `atlassian-webco` once
   (`mcp__atlassian-webco__authenticate`) under an account that can see `webcoindustries.atlassian.net`.
4. Work through the gates in `CLAUDE.md`.

## Ports

Studio Pro's MCP port is **one global preference per Studio Pro version**, shared by every app on
this machine:

| App | Port |
|---|---|
| Titan Time | 7782 (7783–7784 retired, never reused) |
| Demo App | 7785–7786 |
| **WebCoQuote** | **7787** |

Launch one app at a time. If the MCP server won't connect, the last app launched owns the
preference; toggle the server off and on. Only an HTTP call or
`%LOCALAPPDATA%\Mendix\log\11.12.2\log.txt` is evidence — not the dialog, not `Settings.sqlite`.
To move WebCoQuote to another port, edit `instances.json` **and** `.mcp.json`, then run `doctor`.

## Jira

`https://webcoindustries.atlassian.net/jira/software/projects/JJ4784/boards/72/backlog` —
project `JJ4784`, tickets `JJ4784-###`. Reads are pre-allowed; the Gate 6 comment is posted only
after Josh approves its exact text.

## What came over from Titan Time, and what didn't

| Came over | Changed |
|---|---|
| `guard-git.py`, `guard-exec.sh`, `post-write-remind.sh` hooks | `.mpr` name, Titan prose, mirror hint removed |
| `model-code-reviewer` agent, `model-code-review` skill | Titan modules, e2e lane, Jira IDs removed; gates renumbered |
| `model-porter` agent | became `model-builder` (the Gate 3 port builder) |
| `pre-commit-check` skill | rewritten slim: no e2e, mirror checks run as CLAUDE.md Gate 5 step 0 |
| commands, lint rules, `.ai-context` skills | `.mpr` path and Titan references replaced |
| six-gate workflow | kept as six gates; the mirror is `ui\` and Gate 2 builds there |

| Left out | Why |
|---|---|
| `main\tools\` mirror tooling | out of scope (the mirror itself, `ui\`, is in scope as of 2026-10-09 — see `ui\CLAUDE.md`) |
| `tests\`, `tests-wt*`, `e2e-autofix`, `/test`, `e2e-local.sh` | out of scope |
| `shared\` Tier-A sync, junction shims, `tt-checkout.py`, instance marker | they write into the checkout |
| `pre-write-checkpoint.sh` | `git stash create` writes into the model repo's `.git` |
| `ui-research` skill, Titan docs/reference | Titan-specific |

## Adding a second instance later

Not supported by `wq-instance.ps1` (no `new`, `sync` or `retire`). If it's ever needed, a
same-branch second checkout must be read-only — only one same-branch instance may author, because
binary `.mpr` merges can't be text-merged — and it needs its own port above 7787.
