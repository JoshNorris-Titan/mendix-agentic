---
id: SPB-238
title: Move DataConnect onto the suite
type: story
status: done
priority: P1
epic: SPB-097
estimate: L
assignee: josh
labels: []
depends_on: []
requested_by: 
---


# SPB-238 — Move DataConnect onto the suite

## Context

Josh asked (2026-11-06) to put the suite on DataConnect, C:\Users\Josh\Mendix\DataConnect-main (Studio Pro 11.12.2, MCP port 7782, a shared module embedded in Purchasing and other apps). It is not one of the four original projects. Today it runs its own local tooling: a 216-line CLAUDE.md, .claude hooks (guard-exec, pre-write-checkpoint, post-write-remind), 9 mxcli commands, 29 lint rules, .ai-context skills and mxcli. All of these are gitignored, so none are in the team repo. Unlike the other projects there is no workspace folder around the checkout: the checkout is the folder Claude runs in.

## Acceptance criteria

- [x] The move is done on a proof copy first (`C:\Users\Josh\Mendix\spb-238-proof\dataconnect`), with `workspace-doctor.mjs` run there, and Josh approves a proof page before the real folder changes
- [x] DataConnect has a workspace folder `C:\Users\Josh\Mendix\DataConnect` with the checkout moved inside it as `main`; the checkout's git state (branch, commits, uncommitted `.gitignore` edit) is unchanged by the move
- [x] The workspace declares the suite from GitHub at `ref: "release"` with `autoUpdate: false`, enables only `mendix-agentic@mendix-agentic`, has it installed at project scope, and records the version with `upgrade-suite`
- [x] `mendix-project.json` carries `checkout: "main"`, `studioProVersion: "11.12.2"`, `mcpPort: 7788`, `identity.modules` (DataConnect, DataConnect_UI, ZMX_MASTERDATA_SRV), `lint.enabled` with a register started from today's findings, no mirror, no end-to-end tests; `settings.mjs problems` is empty
- [x] DataConnect's own rules (shared-module blast radius, SAP service modules not hand-edited, why mxcli is read-only, bug hypothesis before plan, DC-### tickets, no E2E, project map) are in the workspace `CLAUDE.md`; what duplicates the suite core is cut, shown on the proof first
- [x] Its own hooks and slash commands are retired (the suite covers them); of `.ai-context/skills` only the integration notes stay
- [x] No file in the workspace is a private copy of a suite file (listed and checked against the suite)
- [x] `workspace-doctor.mjs` passes in the real workspace, a session started there loads the suite and reads DataConnect's rules, and the external backup `C:\Users\Josh\dataconnect-agentic-config` is updated to the new layout

## Notes

2026-11-06: Gate 1 at `reviews/spb-238-gate-1.html`, waiting on approval. Found while reading: the checkout is 24 commits behind `origin/main` and has an uncommitted `.gitignore` edit (left alone); its MCP port 7782 is Titan Time's (both 11.12.2, one global port setting); an external backup of its agent files is at `C:\Users\Josh\dataconnect-agentic-config`; tickets are `DC-###`, pasted, no Jira.

**Gate 1 approved (Josh, 2026-11-06), all recommendations:** (1) new workspace `Mendix\DataConnect` with the checkout moved in as `main`; (2) its own MCP port 7788; (3) lint on, register started from today's findings; (4) keep only the integration notes in `.ai-context/skills` (OData, REST, JSON mappings, database connections, business events, Java actions), retire the rest.

**Proof (2026-11-06)** on `C:\Users\Josh\Mendix\spb-238-proof\dataconnect` (robocopy of `DataConnect-main` into `main\`, dates kept; git state unchanged: `main` at `7937a452`, only the `.gitignore` edit). Workspace laid out: `CLAUDE.md` (216 → 127 lines, `claude-md-cut.diff`), `.mcp.json` on 7788, `.claude/settings.json` declaring the suite, `.claude/mendix-project.json` (identity modules, `workflow.skip: ["mirror"]`, `tests.unit: false`, `tests.newEndToEnd: false`, `standardMendixMode: true` (184 Data grid 2 uses), `checkoutWrites` lint-rules, `lint.exclude` System plus the 7 `ZMX_*_SRV`), `docs/lint-register.md`, `plans/`, 9 integration notes plus a README in `.ai-context/skills`; in `main\` only gitignored `.claude/lint-rules` (now the suite's set exactly; `orphaned_elements` off as the suite ships it), `.claude/settings.json` (git deny) and a pointer `CLAUDE.md`. Retired: hooks, 9 commands, `vscode-mdl.vsix`, `.playwright`, `.mxcli-checkpoint`, `AGENTS.md`, 41 notes. Evidence in `reviews/spb-238-evidence/`: `proof-doctor.txt` (all clear, `settings.mjs problems` []), `proof-session-start.txt` (27 skills, core, `# DataConnect: project rules`, mirror step left out), `proof-guards.txt`, `proof-lint-final.txt` + `proof-lint-register.txt` (2,041 of 2,041 accepted, full mode), `proof-private-copies.txt` (only the 29 lint rules equal suite files). `upgrade.mjs --check`: 1.20.0/1.20.0/1.20.0. Found: the checkout is 24 commits behind, so the suite's first-write check will refuse until Josh updates from Studio Pro; Sales (11.12.2) is open, so DataConnect can't open until it closes. Waiting on `reviews/spb-238-proof-review.html`.

**Proof review approved (Josh, 2026-11-06), all recommendations:** (1) the CLAUDE.md cut as drafted; (2) the seven `ZMX_*_SRV` modules out of lint (`lint.exclude`); (3) the security findings stay accepted as open, and a DataConnect security review ticket is filed here; (4) `standardMendixMode: true`; (5) `tests.unit: false`.

**Real move (2026-11-06).** Backups of every agentic file and the checkout's git state in `reviews/spb-238-evidence/real-before/` (152 files). `DataConnect-main` moved (one `Move-Item`, Studio Pro had it closed) to `C:\Users\Josh\Mendix\DataConnect\main`; HEAD still `7937a452`, `git status` still only ` M .gitignore`. Workspace laid out as the proof: `diff -rq` against the proof shows only the proof's `.claude/state` (session state). `claude plugin install --scope project`; `upgrade.mjs --check` 1.20.0/1.20.0/1.20.0. Evidence: `real-doctor.txt` (settings problems [], doctor all clear, standard Mendix mode shown), `real-lint.txt` + `real-lint-register.txt` (2,041 of 2,041 accepted, full mode), `real-guards.txt` (main commit/push/reset --hard, mxcli exec/docker, shell write into main denied; status, lint, lint-rules copy allowed), `real-session-start.txt` (27 skills, core, `# DataConnect: project rules`, mirror step left out), `real-launch-checks.txt` (checkout BEHIND server `549f4f2`, so first writes stop until Josh updates from Studio Pro; `open-studio-pro -WhatIf` refuses only for the open Sales 11.12.2 and 1.3 GB free RAM). External backup `C:\Users\Josh\dataconnect-agentic-config`: `backup.ps1`/`restore.ps1` point at the workspace layout, re-run, committed `f416061` (local repo, no remote). Security review filed as SPB-239. A `claude -p` there notes the workspace isn't trusted yet: Josh opens Claude Code there once interactively and accepts the trust dialog.

**Fresh-context review (2026-11-06)**, 11 findings. Wrong, checked: (1) "the before copies are incomplete": `real-before/` holds every hidden file too (`.claude/settings.json`, `.mcp.json`, all three hooks, all nine commands, all 55 notes incl. `studio-pro-mcp.md` and `mxcli-fallback.md`); the reviewer listed without hidden files. (2) "lint never runs because Claude never commits": Gate 6 runs `pre-commit-check` step L (lint against the register) on every ticket. Fixed: (3) `main\.gitattributes` (gitignored, local) added to `backup.ps1`/`restore.ps1`; (7) `.playwright\cli.config.json` (headless, isolated, localhost 8079-8085) restored at the workspace root and backed up; (8) the notes README names the dead links and their replacements; (9) `plans\README.md` marked as the planner-era archive; (10) `CLAUDE.md` lists everything `main\.claude\settings.json` denies, says a session in `main\` still reads the rules, restores the Marketplace modules, OIDC and 30 modules to the project map, and names the backup; `main\CLAUDE.md` likewise. Backup re-run, committed `b3a4835` (the commit before it, `d60ecb6`, carries only the doc updates despite its message). Left for Josh: (4) update from Studio Pro before the first write (24 behind); (5) accept the workspace trust dialog once; (6) the pre-existing `.gitignore` edit in `main` stays his to commit or drop. Left as is: (11) the `git -C * commit:*` deny shapes are the same ones Titan Time's checkout uses. After the fixes: doctor all clear, `main` git state unchanged.

Evidence page `reviews/spb-238-evidence.html`, waiting on Josh.

**Evidence approved (Josh, 2026-11-06):** close approved. Page: `reviews/spb-238-evidence.html`.

**Close-out review (2026-11-06).** Discovered: the repository CLAUDE.md project list now names DataConnect; SPB-221 noted (89 CONV013 rows in DataConnect). The security review was already filed as SPB-239. Invalidated: none. Deferrable: none (nothing is ready). Assumptions: no decision records exist. Proof copy `C:\Users\Josh\Mendix\spb-238-proof` kept, like the other proofs.
